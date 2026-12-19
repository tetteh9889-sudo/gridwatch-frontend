// Change this URL when you deploy your backend to Render
const API_BASE_URL = "http://localhost:3003/api";

// Short way to find an element by its id
const $ = (id) => document.getElementById(id);

// DOM Elements
const statusMessage = $("statusMessage");
const navBar = $("navBar");
const navAdminBtn = $("navAdminBtn");
const loginForm = $("loginForm");
const registerForm = $("registerForm");
const reportList = $("reportList");
const tipsList = $("tipsList");

// The five views (pages). Only one is visible at a time
const views = ["authView", "feedView", "tipsView", "profileView", "adminView"];

// Who is logged in? Saved in the browser so a page refresh does not log you out
let token = localStorage.getItem("token");
let currentUser = JSON.parse(localStorage.getItem("user") || "null");

// Tracks which mode we are in
let showingBookmarks = false;
let editingAdvisoryId = null;

// ---------- Helpers ----------

// Show a temporary feedback banner
function showMessage(text, type = "success") {
  statusMessage.textContent = text;
  statusMessage.className = `alert ${type}`;
}

// Stops text typed by users from being run as HTML
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text ?? "";
  return div.innerHTML;
}

// One place for every fetch call. It adds the token and throws an error if the server says no
async function request(path, method = "GET", body = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }
  return data;
}

// Show one view and hide the others
function showView(viewId) {
  statusMessage.className = "alert hidden";
  views.forEach((id) => $(id).classList.toggle("hidden", id !== viewId));
}

// Show the menu only when logged in. Show the Admin button only for admins
function updateNav() {
  const loggedIn = Boolean(token && currentUser);
  navBar.classList.toggle("hidden", !loggedIn);
  navAdminBtn.classList.toggle("hidden", !(loggedIn && currentUser.role === "admin"));
}

// ---------- 1. LOGIN, REGISTER, LOGOUT ----------

// POST /api/auth/login
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await request("/auth/login", "POST", {
      email: $("loginEmail").value.trim(),
      password: $("loginPassword").value
    });

    token = data.token;
    currentUser = data.user;
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(currentUser));

    loginForm.reset();
    updateNav();
    showView("feedView");
    showMessage(data.message, "success");
    fetchReports();
  } catch (error) {
    showMessage(error.message, "error");
  }
});

// POST /api/auth/register
registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await request("/auth/register", "POST", {
      name: $("registerName").value.trim(),
      email: $("registerEmail").value.trim(),
      password: $("registerPassword").value
    });

    registerForm.reset();
    switchAuthMode();
    showMessage(`${data.message}. Please log in.`, "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
});

// Switch between the Login form and the Register form
function switchAuthMode() {
  const showingLogin = !loginForm.classList.contains("hidden");
  loginForm.classList.toggle("hidden", showingLogin);
  registerForm.classList.toggle("hidden", !showingLogin);
  $("authTitle").textContent = showingLogin ? "Register" : "Login";
  $("switchAuthBtn").textContent = showingLogin ? "Have an account? Login" : "Need an account? Register";
}

// Forget the token and go back to the login view
function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  updateNav();
  showView("authView");
}

// ---------- 2. FEED (reports) ----------

// READ ALL - GET /api/reports (with the search and filter values)
async function fetchReports() {
  const params = new URLSearchParams();
  if ($("filterArea").value.trim()) params.append("area", $("filterArea").value.trim());
  if ($("filterStatus").value) params.append("status", $("filterStatus").value);
  if ($("filterHours").value) params.append("hours", $("filterHours").value);

  try {
    const data = await request(`/reports?${params.toString()}`);
    $("reportCount").textContent = `${data.count} Report${data.count === 1 ? "" : "s"}`;
    renderReports(data.reports);
    fetchSummary();
  } catch (error) {
    reportList.innerHTML = `<p class="empty-state">Could not connect to server: ${escapeHtml(error.message)}</p>`;
  }
}

// Summary of the last 24 hours for the area typed in the search box
async function fetchSummary() {
  const area = $("filterArea").value.trim();
  if (!area) {
    $("summaryBox").innerHTML = "";
    return;
  }

  try {
    const data = await request(`/reports/summary?area=${encodeURIComponent(area)}`);
    $("summaryBox").innerHTML = data.summary.length === 0
      ? `No reports for ${escapeHtml(area)} in the last 24 hours.`
      : `<strong>Last 24 hours in ${escapeHtml(area)}:</strong> ` +
        data.summary.map((row) => `${escapeHtml(row.status)}: ${row.total}`).join(" | ");
  } catch (error) {
    $("summaryBox").innerHTML = "";
  }
}

// Render the report cards
function renderReports(reports) {
  if (reports.length === 0) {
    reportList.innerHTML = `<p class="empty-state">No reports found. Post one or change the filters.</p>`;
    return;
  }

  reportList.innerHTML = "";
  const isAdmin = currentUser && currentUser.role === "admin";

  reports.forEach((report) => {
    const card = document.createElement("article");
    const pillClass = report.status === "Power On" ? "on" : report.status === "Outage" ? "outage" : "";
    const cardClass = report.status === "Outage" ? "outage" : report.status === "Low Voltage" ? "low" : "";
    card.className = `item-card ${cardClass}`;

    card.innerHTML = `
      <h3>
        ${escapeHtml(report.area)}
        <span class="status-pill ${pillClass}">${escapeHtml(report.status)}</span>
        ${report.is_verified ? '<span class="badge">Verified</span>' : ""}
      </h3>
      <p>${escapeHtml(report.notes || "No notes")}</p>
      <small>
        Duration: ${escapeHtml(report.est_duration || "Unknown")} |
        By ${escapeHtml(report.reporter_name)} |
        ${new Date(report.created_at).toLocaleString()}
      </small>
      <div class="actions-cell">
        <button class="btn btn-outline btn-confirm">Confirm (${report.confirmations})</button>
        ${isAdmin ? '<button class="btn btn-primary btn-verify">Verify</button>' : ""}
        ${isAdmin ? '<button class="btn btn-dark btn-remove">Remove</button>' : ""}
      </div>
    `;

    // Attach click handlers directly to the card's buttons
    card.querySelector(".btn-confirm").addEventListener("click", () => {
      reportAction(`/reports/${report.id}/confirm`, "POST");
    });
    if (isAdmin) {
      card.querySelector(".btn-verify").addEventListener("click", () => {
        reportAction(`/admin/reports/${report.id}/verify`, "PUT");
      });
      card.querySelector(".btn-remove").addEventListener("click", () => {
        if (confirm("Are you sure you want to remove this report?")) {
          reportAction(`/admin/reports/${report.id}`, "DELETE");
        }
      });
    }

    reportList.appendChild(card);
  });
}

// CREATE - POST /api/reports
$("reportForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await request("/reports", "POST", {
      area: $("area").value.trim(),
      status: $("status").value,
      estDuration: $("estDuration").value.trim(),
      notes: $("notes").value.trim()
    });

    $("reportForm").reset();
    showMessage(data.message, "success");
    fetchReports();
  } catch (error) {
    showMessage(error.message, "error");
  }
});

// CONFIRM / VERIFY / DELETE a report, then reload the list
async function reportAction(path, method) {
  try {
    const data = await request(path, method);
    showMessage(data.message, "success");
    fetchReports();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

// ---------- 3. TIPS and ADVISORIES ----------

// READ ALL - GET /api/tips (or /api/tips/bookmarks/mine)
async function fetchTips() {
  const params = new URLSearchParams();
  if ($("tipSearch").value.trim()) params.append("search", $("tipSearch").value.trim());
  if ($("tipCategory").value) params.append("category", $("tipCategory").value);

  const path = showingBookmarks ? "/tips/bookmarks/mine" : `/tips?${params.toString()}`;

  try {
    const data = await request(path);
    $("tipCount").textContent = `${data.count} Tip${data.count === 1 ? "" : "s"}`;
    renderTips(data.tips);
  } catch (error) {
    tipsList.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
  }
  fetchAdvisories();
}

function renderTips(tips) {
  if (tips.length === 0) {
    tipsList.innerHTML = `<p class="empty-state">${showingBookmarks ? "You have no bookmarks yet." : "No tips found."}</p>`;
    return;
  }

  tipsList.innerHTML = "";

  tips.forEach((tip) => {
    const card = document.createElement("article");
    card.className = "item-card";

    card.innerHTML = `
      <h3>${escapeHtml(tip.title)} <span class="status-pill">${escapeHtml(tip.category)}</span></h3>
      <p>${escapeHtml(tip.body)}</p>
      <div class="actions-cell">
        <button class="btn btn-outline btn-bookmark">${showingBookmarks ? "Remove Bookmark" : "Bookmark"}</button>
      </div>
    `;

    card.querySelector(".btn-bookmark").addEventListener("click", () => toggleBookmark(tip.id));
    tipsList.appendChild(card);
  });
}

// CREATE / DELETE - POST /api/tips/:id/bookmark (adds it, or removes it if it was already saved)
async function toggleBookmark(tipId) {
  try {
    const data = await request(`/tips/${tipId}/bookmark`, "POST");
    showMessage(data.message, "success");
    fetchTips();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

// READ ALL - GET /api/advisories (shown in the Tips view and, with Edit buttons, in the Admin view)
async function fetchAdvisories() {
  try {
    const data = await request("/advisories");
    renderAdvisories($("advisoryList"), data.advisories, false);
    renderAdvisories($("adminAdvisoryList"), data.advisories, true);
  } catch (error) {
    $("advisoryList").innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
  }
}

function renderAdvisories(listElement, advisories, canEdit) {
  if (advisories.length === 0) {
    listElement.innerHTML = `<p class="empty-state">No advisories yet.</p>`;
    return;
  }

  listElement.innerHTML = "";

  advisories.forEach((advisory) => {
    const card = document.createElement("article");
    card.className = "item-card";

    card.innerHTML = `
      <h3>${escapeHtml(advisory.title)}</h3>
      <p>${escapeHtml(advisory.body)}</p>
      <small>${new Date(advisory.updated_at).toLocaleString()}</small>
      ${canEdit ? '<button class="btn btn-outline btn-edit">Edit</button>' : ""}
    `;

    if (canEdit) {
      card.querySelector(".btn-edit").addEventListener("click", () => startEditAdvisory(advisory));
    }
    listElement.appendChild(card);
  });
}

// ---------- 4. PROFILE ----------

// READ ONE - GET /api/users/me
async function loadProfile() {
  try {
    const data = await request("/users/me");
    $("profileName").value = data.user.name;
    $("profileEmail").value = data.user.email;
    $("profileCity").value = data.user.city || "";
    $("profileNeighborhood").value = data.user.neighborhood || "";
    $("profileBackup").value = data.user.backup_setup || "none";
  } catch (error) {
    showMessage(error.message, "error");
  }
}

// UPDATE - PUT /api/users/me
$("profileForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await request("/users/me", "PUT", {
      name: $("profileName").value.trim(),
      city: $("profileCity").value.trim(),
      neighborhood: $("profileNeighborhood").value.trim(),
      backupSetup: $("profileBackup").value
    });

    currentUser.name = data.user.name;
    localStorage.setItem("user", JSON.stringify(currentUser));
    showMessage(data.message, "success");
  } catch (error) {
    showMessage(error.message, "error");
  }
});

// ---------- 5. ADMIN ----------

// READ - GET /api/admin/stats
async function fetchStats() {
  try {
    const data = await request("/admin/stats");
    $("statReports").textContent = data.stats.total_reports;
    $("statAreas").textContent = data.stats.active_outage_areas;
    $("statUsers").textContent = data.stats.registered_users;
    fetchAdvisories();
  } catch (error) {
    showMessage(error.message, "error");
  }
}

// CREATE (POST) or UPDATE (PUT) an advisory
$("advisoryForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const payload = {
    title: $("advisoryTitle").value.trim(),
    body: $("advisoryBody").value.trim()
  };

  try {
    const data = editingAdvisoryId
      ? await request(`/admin/advisories/${editingAdvisoryId}`, "PUT", payload)
      : await request("/admin/advisories", "POST", payload);

    showMessage(data.message, "success");
    resetAdvisoryForm();
    fetchAdvisories();
  } catch (error) {
    showMessage(error.message, "error");
  }
});

// Fill the form when the admin clicks "Edit" on an advisory
function startEditAdvisory(advisory) {
  editingAdvisoryId = advisory.id;
  $("advisoryTitle").value = advisory.title;
  $("advisoryBody").value = advisory.body;
  $("advisoryFormTitle").textContent = "Edit Advisory";
  $("advisoryModeBadge").textContent = "EDIT MODE";
  $("advisorySubmitBtn").textContent = "Update Advisory";
  $("advisoryCancelBtn").classList.remove("hidden");
}

// Reset the form back to publish mode
function resetAdvisoryForm() {
  editingAdvisoryId = null;
  $("advisoryForm").reset();
  $("advisoryFormTitle").textContent = "Publish an Advisory";
  $("advisoryModeBadge").textContent = "NEW";
  $("advisorySubmitBtn").textContent = "Publish";
  $("advisoryCancelBtn").classList.add("hidden");
}

// ---------- Buttons and start-up ----------

$("navFeedBtn").addEventListener("click", () => {
  showView("feedView");
  fetchReports();
});

$("navTipsBtn").addEventListener("click", () => {
  showView("tipsView");
  fetchTips();
});

$("navProfileBtn").addEventListener("click", () => {
  showView("profileView");
  loadProfile();
});

$("navAdminBtn").addEventListener("click", () => {
  showView("adminView");
  fetchStats();
});

$("logoutBtn").addEventListener("click", logout);
$("filterBtn").addEventListener("click", fetchReports);
$("switchAuthBtn").addEventListener("click", switchAuthMode);
$("advisoryCancelBtn").addEventListener("click", resetAdvisoryForm);
$("tipFilterBtn").addEventListener("click", fetchTips);

$("tipsAllBtn").addEventListener("click", () => {
  showingBookmarks = false;
  fetchTips();
});

$("tipsBookmarksBtn").addEventListener("click", () => {
  showingBookmarks = true;
  fetchTips();
});

// Decide what to show as soon as the page opens
updateNav();
if (token && currentUser) {
  showView("feedView");
  fetchReports();
} else {
  showView("authView");
}
