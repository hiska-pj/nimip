const API_URL = "http://localhost:5000";

// =========================
// AUTH HELPERS
// =========================
function getUser() {
  return localStorage.getItem("user");
}

function getRole() {
  return (localStorage.getItem("role") || "").toLowerCase();
}

function logout() {
  localStorage.removeItem("user");
  localStorage.removeItem("role");
  window.location.href = "login.html";
}

function protectAdmin() {
  const user = getUser();
  const role = getRole();

  if (!user || role !== "admin") {
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1020;color:white;padding:24px;font-family:Arial,sans-serif;">
        <div style="background:#11172a;border:1px solid rgba(255,255,255,.08);padding:28px;border-radius:20px;max-width:480px;width:100%;text-align:center;">
          <h2 style="margin:0 0 10px;">Admin only</h2>
          <p style="margin:0 0 18px;color:#aeb7d0;">You do not have access to this page.</p>
          <a href="login.html" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:12px;background:white;color:black;text-decoration:none;font-weight:700;">Go to Login</a>
        </div>
      </div>
    `;
    throw new Error("Admin only");
  }
}

// =========================
// TAB SWITCHER
// =========================
function showTab(tabId, btnEl) {
  document.querySelectorAll(".admin-tab").forEach(tab => {
    tab.classList.remove("active");
  });

  document.querySelectorAll(".admin-nav-btn").forEach(btn => {
    btn.classList.remove("active");
  });

  const tab = document.getElementById(tabId);
  if (tab) tab.classList.add("active");
  if (btnEl) btnEl.classList.add("active");

  const title = document.getElementById("adminPageTitle");
  const subtitle = document.getElementById("adminPageSubtitle");

  if (tabId === "dashboardTab") {
    title.textContent = "Dashboard";
    subtitle.textContent = "Overview of invoices, withdrawals and payment reviews";
  } else if (tabId === "withdrawalsTab") {
    title.textContent = "Withdrawals";
    subtitle.textContent = "Review and manage payout requests";
  } else if (tabId === "paymentsTab") {
    title.textContent = "Payments";
    subtitle.textContent = "Review submitted invoice payment proofs";
  }
}

// expose to inline onclick
window.showTab = showTab;
window.logout = logout;

// =========================
// API LOADERS
// =========================
async function loadInvoices() {
  const res = await fetch(`${API_URL}/invoices`);
  const data = await res.json();
  return Object.values(data.invoices || {});
}

async function loadWithdraws() {
  // supports either /withdraws or /withdrawals if your backend differs
  try {
    const res = await fetch(`${API_URL}/withdraws`);
    if (res.ok) {
      const data = await res.json();
      return Object.values(data.withdraws || {});
    }
  } catch (e) {}

  try {
    const res = await fetch(`${API_URL}/withdrawals`);
    if (res.ok) {
      const data = await res.json();
      return Object.values(data.withdrawals || {});
    }
  } catch (e) {}

  return [];
}

// =========================
// RENDER DASHBOARD
// =========================
function renderDashboard(invoices, withdraws) {
  const totalInvoices = invoices.length;
  const pendingPayments = invoices.filter(i => i.status === "submitted").length;
  const paidInvoices = invoices.filter(i => i.status === "paid").length;
  const pendingWithdrawals = withdraws.filter(w => w.status === "pending").length;

  document.getElementById("statInvoices").textContent = totalInvoices;
  document.getElementById("statPendingPayments").textContent = pendingPayments;
  document.getElementById("statPaidInvoices").textContent = paidInvoices;
  document.getElementById("statPendingWithdrawals").textContent = pendingWithdrawals;

  // recent payment reviews
  const recentPayments = [...invoices]
    .filter(i => i.status === "submitted" || i.txHash)
    .sort((a, b) => (b.paymentSubmittedAt || b.createdAt || 0) - (a.paymentSubmittedAt || a.createdAt || 0))
    .slice(0, 5);

  const paymentsBox = document.getElementById("dashboardRecentPayments");
  if (!recentPayments.length) {
    paymentsBox.innerHTML = `<div class="admin-empty">No recent payment reviews</div>`;
  } else {
    paymentsBox.innerHTML = recentPayments.map(i => `
      <div class="admin-mini-item">
        <div>
          <div class="admin-mini-title">${escapeHtml(i.freelancerName || "Invoice")}</div>
          <div class="admin-mini-sub">${escapeHtml(i.user || "Unknown user")} • ${escapeHtml(i.amount || "0")} ${escapeHtml(i.currency || "")}</div>
        </div>
        <span class="admin-badge ${badgeClass(i.status)}">${escapeHtml(i.status || "pending")}</span>
      </div>
    `).join("");
  }

  // recent withdrawals
  const recentWithdraws = [...withdraws]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 5);

  const withdrawBox = document.getElementById("dashboardRecentWithdrawals");
  if (!recentWithdraws.length) {
    withdrawBox.innerHTML = `<div class="admin-empty">No recent withdrawal requests</div>`;
  } else {
    withdrawBox.innerHTML = recentWithdraws.map(w => `
      <div class="admin-mini-item">
        <div>
          <div class="admin-mini-title">${escapeHtml(w.user || "Unknown user")}</div>
          <div class="admin-mini-sub">${escapeHtml(w.amount || "0")} NIM • ${shortAddress(w.walletAddress || "")}</div>
        </div>
        <span class="admin-badge ${badgeClass(w.status)}">${escapeHtml(w.status || "pending")}</span>
      </div>
    `).join("");
  }
}

// =========================
// RENDER WITHDRAWALS TAB
// =========================
function renderWithdrawals(withdraws) {
  const wrap = document.getElementById("withdrawalsList");

  if (!withdraws.length) {
    wrap.innerHTML = `<div class="admin-empty">No withdrawal requests found.</div>`;
    return;
  }

  withdraws.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  wrap.innerHTML = withdraws.map(w => `
    <div class="admin-row-card">
      <div class="admin-row-main">
        <div class="admin-row-top">
          <div class="admin-row-title">${escapeHtml(w.user || "Unknown user")}</div>
          <span class="admin-badge ${badgeClass(w.status)}">${escapeHtml(w.status || "pending")}</span>
        </div>

        <div class="admin-meta-grid">
          <div><span class="admin-meta-label">Amount</span>${escapeHtml(w.amount || "0")} NIM</div>
          <div><span class="admin-meta-label">Wallet</span>${escapeHtml(w.walletAddress || "-")}</div>
          <div><span class="admin-meta-label">Requested</span>${formatDate(w.createdAt)}</div>
          <div><span class="admin-meta-label">Tx Hash</span>${escapeHtml(w.txHash || "-")}</div>
        </div>
      </div>

      ${w.status === "pending" ? `
        <div class="admin-actions">
          <button class="admin-action-btn approve" onclick="approveWithdraw('${w.id}')">Approve</button>
          <button class="admin-action-btn reject" onclick="rejectWithdraw('${w.id}')">Reject</button>
        </div>
      ` : ""}
    </div>
  `).join("");
}

// =========================
// RENDER PAYMENTS TAB
// =========================
function renderPayments(invoices) {
  const wrap = document.getElementById("paymentsList");

  const paymentReviews = invoices
    .filter(i => i.status === "submitted" || i.txHash);

  if (!paymentReviews.length) {
    wrap.innerHTML = `<div class="admin-empty">No payment review requests found.</div>`;
    return;
  }

  paymentReviews.sort((a, b) => (b.paymentSubmittedAt || b.createdAt || 0) - (a.paymentSubmittedAt || a.createdAt || 0));

  wrap.innerHTML = paymentReviews.map(i => `
    <div class="admin-row-card">
      <div class="admin-row-main">
        <div class="admin-row-top">
          <div class="admin-row-title">${escapeHtml(i.freelancerName || "Invoice")}</div>
          <span class="admin-badge ${badgeClass(i.status)}">${escapeHtml(i.status || "pending")}</span>
        </div>

        <div class="admin-meta-grid">
          <div><span class="admin-meta-label">User</span>${escapeHtml(i.user || "-")}</div>
          <div><span class="admin-meta-label">Amount</span>${escapeHtml(i.amount || "0")} ${escapeHtml(i.currency || "")}</div>
          <div><span class="admin-meta-label">Description</span>${escapeHtml(i.description || "-")}</div>
          <div><span class="admin-meta-label">Tx Hash</span>${escapeHtml(i.txHash || "-")}</div>
          <div><span class="admin-meta-label">Submitted</span>${formatDate(i.paymentSubmittedAt || i.createdAt)}</div>
          <div><span class="admin-meta-label">Invoice ID</span>${escapeHtml(i.id || "-")}</div>
        </div>
      </div>

      ${i.status === "submitted" ? `
        <div class="admin-actions">
          <button class="admin-action-btn approve" onclick="approvePayment('${i.id}')">Approve</button>
          <button class="admin-action-btn reject" onclick="rejectPayment('${i.id}')">Reject</button>
        </div>
      ` : ""}
    </div>
  `).join("");
}

// =========================
// ACTIONS
// =========================
async function approveWithdraw(id) {
  try {
    const res = await fetch(`${API_URL}/admin/withdraw/${id}/approve`, {
      method: "POST"
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || "Failed to approve withdrawal");
      return;
    }
    await loadAdminData();
  } catch (err) {
    console.error(err);
    alert("Server error while approving withdrawal");
  }
}

async function rejectWithdraw(id) {
  try {
    const res = await fetch(`${API_URL}/admin/withdraw/${id}/reject`, {
      method: "POST"
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || "Failed to reject withdrawal");
      return;
    }
    await loadAdminData();
  } catch (err) {
    console.error(err);
    alert("Server error while rejecting withdrawal");
  }
}

async function approvePayment(id) {
  try {
    const res = await fetch(`${API_URL}/admin/payment/${id}/approve`, {
      method: "POST"
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || "Failed to approve payment");
      return;
    }
    await loadAdminData();
  } catch (err) {
    console.error(err);
    alert("Server error while approving payment");
  }
}

async function rejectPayment(id) {
  try {
    const res = await fetch(`${API_URL}/admin/payment/${id}/reject`, {
      method: "POST"
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || "Failed to reject payment");
      return;
    }
    await loadAdminData();
  } catch (err) {
    console.error(err);
    alert("Server error while rejecting payment");
  }
}

window.approveWithdraw = approveWithdraw;
window.rejectWithdraw = rejectWithdraw;
window.approvePayment = approvePayment;
window.rejectPayment = rejectPayment;

// =========================
// LOAD ALL ADMIN DATA
// =========================
async function loadAdminData() {
  try {
    const [invoices, withdraws] = await Promise.all([
      loadInvoices(),
      loadWithdraws()
    ]);

    renderDashboard(invoices, withdraws);
    renderWithdrawals(withdraws);
    renderPayments(invoices);
  } catch (err) {
    console.error("Admin load error:", err);

    const ids = [
      "dashboardRecentPayments",
      "dashboardRecentWithdrawals",
      "withdrawalsList",
      "paymentsList"
    ];

    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = `<div class="admin-empty">Failed to load data</div>`;
    });
  }
}

// =========================
// HELPERS
// =========================
function formatDate(ts) {
  if (!ts) return "-";
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "-";
  }
}

function shortAddress(address) {
  if (!address) return "-";
  if (address.length <= 18) return address;
  return address.slice(0, 10) + "..." + address.slice(-6);
}

function badgeClass(status) {
  const s = (status || "").toLowerCase();
  if (s === "paid" || s === "approved") return "success";
  if (s === "rejected") return "danger";
  if (s === "submitted") return "warning";
  return "neutral";
}

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// =========================
// INIT
// =========================
document.addEventListener("DOMContentLoaded", async () => {
  protectAdmin();

  const user = getUser();
  const userBox = document.getElementById("adminUserEmail");
  if (userBox) userBox.textContent = user || "admin";

  await loadAdminData();
});