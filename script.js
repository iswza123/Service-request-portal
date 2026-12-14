// ===== Service Request Portal: script.js (connected to the C# API) =====

// The address of your C# API (it must be running).
const API_URL = "http://localhost:5000/api/requests";

// ---- 1. Grab elements ----
const form = document.querySelector(".form-card");
const titleEl = document.getElementById("title");
const descEl = document.getElementById("desc");
const categoryEl = document.getElementById("category");
const assetEl = document.getElementById("asset");
const priorityEl = document.getElementById("priority");
const targetEl = document.getElementById("target");
const countEl = document.getElementById("count");
const summaryEl = document.getElementById("summary");
const descPreview = document.getElementById("descPreview");
const impactGroup = document.getElementById("impactGroup");
const urgencyGroup = document.getElementById("urgencyGroup");
const draftBtn = document.querySelector(".btn-outline");
const submitBtn = document.querySelector(".btn-primary");
const tableBody = document.querySelector(".records tbody");

// Live preview values, in the same order as the <dd> tags
const [pTitle, pCategory, pAsset, pPriority, pTarget] = document.querySelectorAll(".preview dd");
const previewBadge = document.querySelector(".preview-head .badge");
const DEFAULT_TEXT = "The description will appear here as safe text.";

// ---- 2. Helpers ----
function formatDate(date) {
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// "2026-12-12" (from the API) -> a Date
function parseISO(text) {
  const [y, m, d] = text.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function selected(name) {
  const radio = document.querySelector(`input[name="${name}"]:checked`);
  return radio ? radio.value : null;
}

function showToast(message) {
  const old = document.getElementById("toast");
  if (old) old.remove();
  const toast = document.createElement("div");
  toast.id = "toast";
  toast.textContent = message;
  toast.style.cssText =
    "position:fixed;right:24px;bottom:24px;background:#0f2f3a;color:#fff;" +
    "padding:14px 20px;border-radius:8px;font-weight:600;z-index:10;";
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function showMessage(text, ok) {
  summaryEl.textContent = text;
  summaryEl.classList.toggle("ok", !!ok);
  summaryEl.hidden = false;
}

// ---- 3. Priority and target date (preview only; the API decides the real values) ----
function calculate() {
  const impactScore = { individual: 1, team: 2, stopped: 3 }[selected("impact")] || 1;
  const urgencyScore = { routine: 1, soon: 2, immediate: 3 }[selected("urgency")] || 1;
  const total = impactScore + urgencyScore;

  let priority, days;
  if (total >= 5)      { priority = "HIGH";   days = 1; }
  else if (total >= 3) { priority = "NORMAL"; days = 3; }
  else                 { priority = "LOW";    days = 5; }

  const date = new Date();
  date.setDate(date.getDate() + days);
  return { priority, date };
}

// ---- 4. Update fields, counter and live preview ----
function updatePreview() {
  const { priority, date } = calculate();

  priorityEl.value = priority;
  targetEl.value = toISO(date);
  countEl.textContent = descEl.value.length + " / 2000";
  previewBadge.textContent = "DRAFT";
  previewBadge.className = "badge draft";

  pTitle.textContent = titleEl.value.trim() || "Untitled request";
  pCategory.textContent = categoryEl.value || "Not selected";
  pAsset.textContent = assetEl.value.trim() || "Not provided";
  pTarget.textContent = formatDate(date);
  descPreview.textContent = descEl.value.trim() || DEFAULT_TEXT;

  pPriority.textContent = "";
  const badge = document.createElement("span");
  badge.className = "badge " + priority.toLowerCase();
  badge.textContent = priority;
  pPriority.appendChild(badge);
}

// ---- 5. Validation with summary box and red borders ----
function clearErrors() {
  summaryEl.hidden = true;
  summaryEl.textContent = "";
  summaryEl.classList.remove("ok");
  document.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
}

function validate() {
  clearErrors();
  const problems = [];

  function check(failed, element, message) {
    if (failed) { element.classList.add("invalid"); problems.push(message); }
  }

  check(!titleEl.value.trim(), titleEl, "Request title is required.");
  check(descEl.value.trim().length < 10, descEl, "Description must be at least 10 characters.");
  check(!categoryEl.value, categoryEl, "Category is required.");
  check(categoryEl.value === "Hardware" && !assetEl.value.trim(), assetEl, "Asset tag is required for Hardware.");
  check(!selected("impact"), impactGroup, "Business impact is required.");
  check(!selected("urgency"), urgencyGroup, "Urgency is required.");

  if (problems.length) {
    showMessage("Please check: " + problems.join(" "), false);
    summaryEl.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  }
  return true;
}

// ---- 6. Recent requests table (data comes from the API) ----
function statusClass(status) {
  return status === "APPROVED" ? "approved" : "progress";
}

function makeCell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function makeBadgeCell(text, className) {
  const td = document.createElement("td");
  const span = document.createElement("span");
  span.className = "badge " + className;
  span.textContent = text;
  td.appendChild(span);
  return td;
}

function renderRows(list) {
  tableBody.innerHTML = "";

  if (list.length === 0) {
    const tr = document.createElement("tr");
    const td = makeCell("No requests yet. Submit the form to create one.");
    td.colSpan = 5;
    tr.appendChild(td);
    tableBody.appendChild(tr);
    return;
  }

  list.forEach((r) => {
    const tr = document.createElement("tr");

    const first = document.createElement("td");
    const strong = document.createElement("strong");
    strong.textContent = "SR-" + r.requestId;
    const small = document.createElement("small");
    small.textContent = r.title;
    first.append(strong, small);

    tr.append(
      first,
      makeCell(r.category),
      makeBadgeCell(r.priority, r.priority.toLowerCase()),
      makeBadgeCell(r.status, statusClass(r.status)),
      makeCell(formatDate(parseISO(r.targetDate)))
    );
    tableBody.appendChild(tr);
  });
}

async function loadRequests() {
  try {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error("Status " + res.status);
    renderRows(await res.json());
  } catch (err) {
    // API not running: keep the sample rows that are already in the HTML.
    console.warn("Could not load requests from the API:", err.message);
  }
}

// ---- 7. Send the form to the API ----
async function sendToApi() {
  const payload = {
    title: titleEl.value.trim(),
    description: descEl.value.trim(),
    category: categoryEl.value,
    assetTag: assetEl.value.trim(),
    businessImpact: selected("impact"),
    urgency: selected("urgency")
  };

  submitBtn.disabled = true;
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (res.status === 201) {
      const saved = await res.json();
      previewBadge.textContent = saved.status;
      previewBadge.className = "badge progress";
      showToast("Request SR-" + saved.requestId + " created successfully.");
      await loadRequests();
    } else if (res.status === 400) {
      const data = await res.json();
      const messages = Object.values(data.errors || {}).flat();
      showMessage("The API rejected the request: " + messages.join(" "), false);
    } else {
      showMessage("The API returned an error (status " + res.status + ").", false);
    }
  } catch (err) {
    showMessage("Could not reach the API. Check that it is running on " + API_URL, false);
  } finally {
    submitBtn.disabled = false;
  }
}

// ---- 8. Events ----
form.addEventListener("input", (e) => {
  updatePreview();
  const group = e.target.closest("fieldset");
  (group || e.target).classList.remove("invalid");
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!validate()) return;
  sendToApi();
});

// type="reset" clears the fields, so refresh the preview afterwards
form.addEventListener("reset", () => {
  clearErrors();
  setTimeout(updatePreview, 0);
});

draftBtn.addEventListener("click", () => {
  try {
    localStorage.setItem("sr-draft", JSON.stringify({
      title: titleEl.value, desc: descEl.value,
      category: categoryEl.value, asset: assetEl.value
    }));
    showMessage("Draft saved.", true);
  } catch (err) {
    showMessage("Draft could not be saved in this browser.", false);
  }
});

// ---- 9. Start: load any saved draft, draw the preview, load the table ----
try {
  const draft = JSON.parse(localStorage.getItem("sr-draft") || "null");
  if (draft) {
    titleEl.value = draft.title;
    descEl.value = draft.desc;
    categoryEl.value = draft.category;
    assetEl.value = draft.asset;
  }
} catch (err) { /* no draft */ }

updatePreview();
loadRequests();