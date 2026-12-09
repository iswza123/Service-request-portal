using Dapper;
using Microsoft.Data.SqlClient;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

var connectionString = app.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("Missing ConnectionStrings:Default");

const string SelectSql =
    "SELECT RequestId, Title, Description, Category, AssetTag, BusinessImpact, Urgency, " +
    "Priority, Status, CONVERT(varchar(10), TargetDate, 23) AS TargetDate, CreatedAt " +
    "FROM dbo.ServiceRequests";

app.MapGet("/", () => "Service Request API is running. Try GET /api/requests");

app.MapGet("/api/requests", async () =>
{
    await using var db = new SqlConnection(connectionString);
    var rows = await db.QueryAsync<RequestOut>(SelectSql + " ORDER BY RequestId DESC");
    return Results.Ok(rows);
});

app.MapGet("/api/requests/{id:int}", async (int id) =>
{
    await using var db = new SqlConnection(connectionString);
    var row = await db.QuerySingleOrDefaultAsync<RequestOut>(SelectSql + " WHERE RequestId = @id", new { id });
    return row is null ? Results.NotFound() : Results.Ok(row);
});

app.MapPost("/api/requests", async (RequestIn r) =>
{
    var errors = Rules.Validate(r);
    if (errors.Count > 0) return Results.ValidationProblem(errors);

    var p = Rules.Clean(r);
    var (priority, status, target) = Rules.Calculate(p.BusinessImpact, p.Urgency);

    await using var db = new SqlConnection(connectionString);
    var id = await db.ExecuteScalarAsync<int>(
        "INSERT INTO dbo.ServiceRequests " +
        "(Title, Description, Category, AssetTag, BusinessImpact, Urgency, Priority, Status, TargetDate) " +
        "OUTPUT INSERTED.RequestId " +
        "VALUES (@Title, @Description, @Category, @AssetTag, @BusinessImpact, @Urgency, @priority, @status, @target)",
        new { p.Title, p.Description, p.Category, p.AssetTag, p.BusinessImpact, p.Urgency, priority, status, target });

    var created = await db.QuerySingleAsync<RequestOut>(SelectSql + " WHERE RequestId = @id", new { id });
    return Results.Created($"/api/requests/{id}", created);
});

app.MapPut("/api/requests/{id:int}", async (int id, RequestIn r) =>
{
    var errors = Rules.Validate(r);
    if (errors.Count > 0) return Results.ValidationProblem(errors);

    var p = Rules.Clean(r);
    var (priority, _, target) = Rules.Calculate(p.BusinessImpact, p.Urgency);

    await using var db = new SqlConnection(connectionString);
    var rows = await db.ExecuteAsync(
        "UPDATE dbo.ServiceRequests SET Title=@Title, Description=@Description, Category=@Category, " +
        "AssetTag=@AssetTag, BusinessImpact=@BusinessImpact, Urgency=@Urgency, Priority=@priority, " +
        "TargetDate=@target WHERE RequestId=@id",
        new { p.Title, p.Description, p.Category, p.AssetTag, p.BusinessImpact, p.Urgency, priority, target, id });

    if (rows == 0) return Results.NotFound();
    var updated = await db.QuerySingleAsync<RequestOut>(SelectSql + " WHERE RequestId = @id", new { id });
    return Results.Ok(updated);
});

app.MapMethods("/api/requests/{id:int}", new[] { "PATCH" }, async (int id, StatusIn body) =>
{
    var status = Rules.Canon(Rules.Statuses, body.Status);
    if (status is null)
        return Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["status"] = new[] { "Status must be one of: " + string.Join(", ", Rules.Statuses) }
        });

    await using var db = new SqlConnection(connectionString);
    var rows = await db.ExecuteAsync(
        "UPDATE dbo.ServiceRequests SET Status=@status WHERE RequestId=@id", new { status, id });

    if (rows == 0) return Results.NotFound();
    var updated = await db.QuerySingleAsync<RequestOut>(SelectSql + " WHERE RequestId = @id", new { id });
    return Results.Ok(updated);
});

app.MapDelete("/api/requests/{id:int}", async (int id) =>
{
    await using var db = new SqlConnection(connectionString);
    var rows = await db.ExecuteAsync("DELETE FROM dbo.ServiceRequests WHERE RequestId = @id", new { id });
    return rows == 0 ? Results.NotFound() : Results.NoContent();
});

app.Run();

record RequestIn(string? Title, string? Description, string? Category, string? AssetTag,
                 string? BusinessImpact, string? Urgency);

record StatusIn(string? Status);

record RequestOut(int RequestId, string Title, string Description, string Category, string? AssetTag,
                  string BusinessImpact, string Urgency, string Priority, string Status,
                  string TargetDate, DateTime CreatedAt);

record CleanRequest(string Title, string Description, string Category, string? AssetTag,
                    string BusinessImpact, string Urgency);

static class Rules
{
    public static readonly string[] Categories = { "Hardware", "Software", "Access and permissions" };
    public static readonly string[] Impacts = { "individual", "team", "stopped" };
    public static readonly string[] Urgencies = { "routine", "soon", "immediate" };
    public static readonly string[] Statuses =
        { "SUBMITTED", "PENDING APPROVAL", "APPROVED", "IN PROGRESS", "REJECTED", "CLOSED" };

    public static string? Canon(string[] list, string? value) =>
        list.FirstOrDefault(x => string.Equals(x, value?.Trim(), StringComparison.OrdinalIgnoreCase));

    public static Dictionary<string, string[]> Validate(RequestIn r)
    {
        var e = new Dictionary<string, string[]>();

        if (string.IsNullOrWhiteSpace(r.Title)) e["title"] = new[] { "Request title is required." };
        else if (r.Title.Trim().Length > 80) e["title"] = new[] { "Title must be 80 characters or fewer." };

        if (string.IsNullOrWhiteSpace(r.Description) || r.Description.Trim().Length < 10)
            e["description"] = new[] { "Description must be at least 10 characters." };
        else if (r.Description.Length > 2000)
            e["description"] = new[] { "Description must be 2000 characters or fewer." };

        var category = Canon(Categories, r.Category);
        if (category is null) e["category"] = new[] { "Category must be one of: " + string.Join(", ", Categories) };

        if (category == "Hardware" && string.IsNullOrWhiteSpace(r.AssetTag))
            e["assetTag"] = new[] { "Asset tag is required for Hardware requests." };

        if (Canon(Impacts, r.BusinessImpact) is null)
            e["businessImpact"] = new[] { "Business impact must be one of: " + string.Join(", ", Impacts) };

        if (Canon(Urgencies, r.Urgency) is null)
            e["urgency"] = new[] { "Urgency must be one of: " + string.Join(", ", Urgencies) };

        return e;
    }

    public static CleanRequest Clean(RequestIn r) => new(
        r.Title!.Trim(),
        r.Description!.Trim(),
        Canon(Categories, r.Category)!,
        string.IsNullOrWhiteSpace(r.AssetTag) ? null : r.AssetTag.Trim(),
        Canon(Impacts, r.BusinessImpact)!,
        Canon(Urgencies, r.Urgency)!);

    public static (string Priority, string Status, DateTime Target) Calculate(string impact, string urgency)
    {
        int i = impact switch { "team" => 2, "stopped" => 3, _ => 1 };
        int u = urgency switch { "soon" => 2, "immediate" => 3, _ => 1 };
        int total = i + u;

        string priority; int days;
        if (total >= 5) { priority = "HIGH"; days = 1; }
        else if (total >= 3) { priority = "NORMAL"; days = 3; }
        else { priority = "LOW"; days = 5; }

        var status = priority == "HIGH" ? "PENDING APPROVAL" : "SUBMITTED";
        return (priority, status, DateTime.Today.AddDays(days));
    }
}
