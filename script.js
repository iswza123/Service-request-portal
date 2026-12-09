// ===== Service Request Portal: script.js =====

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
const tableBody = document.querySelector(".records tbody");

// Live preview values, in the same order as the <dd> tags
const [pTitle, pCategory, pAsset, pPriority, pTarget] = document.querySelectorAll(".preview dd");

const previewBadge = document.querySelector(".preview-head .badge");
const DEFAULT_TEXT = "The description will appear here as safe text.";
let nextNumber = 1040;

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

function selected(name) {
  const radio = document.querySelector(`input[name="${name}"]:checked`);
  return radio ? radio.value : null;
}

// ---- 3. Priority and target date rules ----
// Nothing selected counts as the lowest score, so the form starts at LOW.
function calculate() {
  const impactScore = { individual: 1, team: 2, stopped: 3 }[selected("impact")] || 1;
  const urgencyScore = { routine: 1, soon: 2, immediate: 3 }[selected("urgency")] || 1;
  const total = impactScore + urgencyScore; // 2 to 6

  let priority, days;
  if (total >= 5)       { priority = "HIGH";   days = 1; }
  else if (total >= 3)  { priority = "NORMAL"; days = 3; }
  else                  { priority = "LOW";    days = 5; }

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

  // textContent keeps typed text safe (never run as HTML)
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
  check(!descEl.value.trim(), descEl, "Description is required.");
  check(!categoryEl.value, categoryEl, "Category is required.");
  check(categoryEl.value === "Hardware" && !assetEl.value.trim(), assetEl, "Asset tag is required for Hardware.");
  check(!selected("impact"), impactGroup, "Business impact is required.");
  check(!selected("urgency"), urgencyGroup, "Urgency is required.");

  if (problems.length) {
    summaryEl.textContent = "Please check: " + problems.join(" ");
    summaryEl.hidden = false;
    summaryEl.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  }
  return true;
}

// ---- 6. Add a submitted request to the Recent requests table ----
function addRow() {
  const { priority, date } = calculate();
  const tr = document.createElement("tr");

  const first = document.createElement("td");
  const strong = document.createElement("strong");
  const id = "SR-" + nextNumber++;
  const statusText = priority === "HIGH" ? "PENDING APPROVAL" : "SUBMITTED";
  strong.textContent = id;
  const small = document.createElement("small");
  small.textContent = titleEl.value.trim();
  first.append(strong, small);

  const cat = document.createElement("td");
  cat.textContent = categoryEl.value;

  const prio = document.createElement("td");
  const prioBadge = document.createElement("span");
  prioBadge.className = "badge " + priority.toLowerCase();
  prioBadge.textContent = priority;
  prio.appendChild(prioBadge);

  const status = document.createElement("td");
  const statusBadge = document.createElement("span");
  statusBadge.className = "badge progress";
  statusBadge.textContent = statusText;
  status.appendChild(statusBadge);

  const target = document.createElement("td");
  target.textContent = formatDate(date);

  tr.append(first, cat, prio, status, target);
  tableBody.prepend(tr);
  return { id, status: statusText };
}

// Small pop-up message at the bottom right (like the trainer's version)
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

// ---- 7. Events ----
form.addEventListener("input", (e) => {
  updatePreview();
  // Remove the red border from a field as soon as the user fixes it
  const group = e.target.closest("fieldset");
  (group || e.target).classList.remove("invalid");
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!validate()) return;
  const result = addRow();
  // The preview badge changes from DRAFT to the request status
  previewBadge.textContent = result.status;
  previewBadge.className = "badge progress";
  showToast("Request " + result.id + " created successfully.");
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
    summaryEl.textContent = "Draft saved.";
    summaryEl.classList.add("ok");
    summaryEl.hidden = false;
  } catch (err) {
    summaryEl.textContent = "Draft could not be saved in this browser.";
    summaryEl.hidden = false;
  }
});

// ---- 8. Start: load any saved draft, then draw the preview ----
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