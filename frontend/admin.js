const API_URL = "https://nimip.space";

function getUser() { return localStorage.getItem("user"); }
function getRole() { return (localStorage.getItem("role") || "").toLowerCase(); }

function logout() {
  localStorage.removeItem("user");
  localStorage.removeItem("role");
  localStorage.removeItem("walletAddress");
  window.location.href = "/";
}

function toast(message, type='info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; setTimeout(() => el.remove(), 300); }, 3500);
}

function protectAdmin() {
  const user = getUser();
  const role = getRole();
  if (!user || role !== "admin") {
    document.body.innerHTML = `
      <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg-base,#06080f);color:white;padding:24px;font-family:Inter,sans-serif;">
        <div style="background:var(--bg-card,#111627);border:1px solid rgba(255,255,255,.08);padding:32px;border-radius:24px;max-width:440px;width:100%;text-align:center;">
          <h2 style="margin:0 0 10px;font-size:24px;">Access Denied</h2>
          <p style="margin:0 0 20px;color:#8892b0;">You need admin privileges to access this page.</p>
          <a href="/" style="display:inline-flex;padding:12px 24px;border-radius:14px;background:linear-gradient(135deg,#6366f1,#06b6d4);color:white;text-decoration:none;font-weight:700;">Go Home</a>
        </div>
      </div>`;
    throw new Error("Admin only");
  }
}

function showTab(tabId, btnEl) {
  document.querySelectorAll(".admin-tab").forEach(tab => tab.classList.remove("active"));
  document.querySelectorAll(".admin-nav-btn").forEach(btn => btn.classList.remove("active"));
  const tab = document.getElementById(tabId);
  if (tab) tab.classList.add("active");
  if (btnEl) btnEl.classList.add("active");
  const titles = {
    dashboardTab: ["Dashboard", "Overview of invoices, withdrawals and payment reviews"],
    withdrawalsTab: ["Withdrawals", "Review and manage payout requests"],
    paymentsTab: ["Payments", "Review submitted invoice payment proofs"],
  };
  const [title, subtitle] = titles[tabId] || ["", ""];
  document.getElementById("adminPageTitle").textContent = title;
  document.getElementById("adminPageSubtitle").textContent = subtitle;
}
window.showTab = showTab;
window.logout = logout;

async function loadInvoices() {
  const res = await fetch(`${API_URL}/invoices`);
  const data = await res.json();
  return Object.values(data.invoices || {});
}

async function loadWithdraws() {
  try {
    const res = await fetch(`${API_URL}/withdraws`);
    if (res.ok) { const data = await res.json(); return Object.values(data.withdraws || {}); }
  } catch (e) {}
  try {
    const res = await fetch(`${API_URL}/withdrawals`);
    if (res.ok) { const data = await res.json(); return Object.values(data.withdrawals || {}); }
  } catch (e) {}
  return [];
}

function badgeClass(status) {
  const s = (status || "").toLowerCase();
  if (s === "paid" || s === "approved") return "badge-paid";
  if (s === "rejected") return "badge-rejected";
  if (s === "submitted") return "badge-submitted";
  if (s === "pending") return "badge-pending";
  return "badge-neutral";
}

function escapeHtml(str) {
  return String(str || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function shortAddress(address) {
  if (!address) return "-";
  if (address.length <= 18) return address;
  return address.slice(0, 10) + "..." + address.slice(-6);
}

function formatDate(ts) {
  if (!ts) return "-";
  try { return new Date(ts).toLocaleString(); } catch { return "-"; }
}

function renderDashboard(invoices, withdraws) {
  document.getElementById("statInvoices").textContent = invoices.length;
  document.getElementById("statPendingPayments").textContent = invoices.filter(i => i.status === "submitted").length;
  document.getElementById("statPaidInvoices").textContent = invoices.filter(i => i.status === "paid").length;
  document.getElementById("statPendingWithdrawals").textContent = withdraws.filter(w => w.status === "pending").length;

  const recentPayments = [...invoices]
    .filter(i => i.status === "submitted" || i.txHash)
    .sort((a, b) => (b.paymentSubmittedAt || b.createdAt || 0) - (a.paymentSubmittedAt || a.createdAt || 0))
    .slice(0, 5);

  const paymentsBox = document.getElementById("dashboardRecentPayments");
  paymentsBox.innerHTML = recentPayments.length
    ? recentPayments.map(i => `
      <div class="admin-row">
        <div class="admin-row-main">
          <div class="admin-row-title">${escapeHtml(i.freelancerName || "Invoice")}</div>
          <div class="admin-row-sub">${escapeHtml(shortAddress(i.user))} &middot; ${escapeHtml(i.amount || "0")} ${escapeHtml(i.currency || "")}</div>
        </div>
        <span class="badge ${badgeClass(i.status)}">${escapeHtml(i.status || "pending")}</span>
      </div>`).join("")
    : '<div class="admin-empty">No recent payments</div>';

  const recentWithdraws = [...withdraws]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 5);

  const withdrawBox = document.getElementById("dashboardRecentWithdrawals");
  withdrawBox.innerHTML = recentWithdraws.length
    ? recentWithdraws.map(w => `
      <div class="admin-row">
        <div class="admin-row-main">
          <div class="admin-row-title">${escapeHtml(shortAddress(w.user))}</div>
          <div class="admin-row-sub">${escapeHtml(w.amount || "0")} NIM &middot; ${shortAddress(w.walletAddress || "")}</div>
        </div>
        <span class="badge ${badgeClass(w.status)}">${escapeHtml(w.status || "pending")}</span>
      </div>`).join("")
    : '<div class="admin-empty">No recent withdrawals</div>';
}

function renderWithdrawals(withdraws) {
  const wrap = document.getElementById("withdrawalsList");
  if (!withdraws.length) { wrap.innerHTML = '<div class="admin-empty">No withdrawal requests found.</div>'; return; }
  withdraws.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  wrap.innerHTML = withdraws.map(w => `
    <div class="admin-row" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
        <div class="admin-row-title">${escapeHtml(shortAddress(w.user))}</div>
        <span class="badge ${badgeClass(w.status)}">${escapeHtml(w.status || "pending")}</span>
      </div>
      <div class="admin-detail-grid" style="margin-top:12px">
        <div><div class="admin-detail-label">Amount</div><div class="admin-detail-value">${escapeHtml(w.amount || "0")} NIM</div></div>
        <div><div class="admin-detail-label">Wallet</div><div class="admin-detail-value" style="font-family:monospace;font-size:12px">${escapeHtml(w.walletAddress || "-")}</div></div>
        <div><div class="admin-detail-label">Requested</div><div class="admin-detail-value">${formatDate(w.createdAt)}</div></div>
        <div><div class="admin-detail-label">Tx Hash</div><div class="admin-detail-value" style="font-family:monospace;font-size:12px">${escapeHtml(w.txHash || "-")}</div></div>
      </div>
      ${w.status === "pending" ? `
        <div class="admin-actions" style="margin-top:12px">
          <button class="btn btn-accent btn-sm" onclick="approveWithdraw('${w.id}')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="rejectWithdraw('${w.id}')">Reject</button>
        </div>` : ""}
    </div>`).join("");
}

function renderPayments(invoices) {
  const wrap = document.getElementById("paymentsList");
  const paymentReviews = invoices.filter(i => i.status === "submitted" || i.txHash);
  if (!paymentReviews.length) { wrap.innerHTML = '<div class="admin-empty">No payment review requests found.</div>'; return; }
  paymentReviews.sort((a, b) => (b.paymentSubmittedAt || b.createdAt || 0) - (a.paymentSubmittedAt || a.createdAt || 0));
  wrap.innerHTML = paymentReviews.map(i => `
    <div class="admin-row" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
        <div class="admin-row-title">${escapeHtml(i.freelancerName || "Invoice")}</div>
        <span class="badge ${badgeClass(i.status)}">${escapeHtml(i.status || "pending")}</span>
      </div>
      <div class="admin-detail-grid" style="margin-top:12px">
        <div><div class="admin-detail-label">User</div><div class="admin-detail-value">${escapeHtml(shortAddress(i.user))}</div></div>
        <div><div class="admin-detail-label">Amount</div><div class="admin-detail-value">${escapeHtml(i.amount || "0")} ${escapeHtml(i.currency || "")}</div></div>
        <div><div class="admin-detail-label">Description</div><div class="admin-detail-value">${escapeHtml(i.description || "-")}</div></div>
        <div><div class="admin-detail-label">Tx Hash</div><div class="admin-detail-value" style="font-family:monospace;font-size:12px">${escapeHtml(i.txHash || "-")}</div></div>
        <div><div class="admin-detail-label">Submitted</div><div class="admin-detail-value">${formatDate(i.paymentSubmittedAt || i.createdAt)}</div></div>
        <div><div class="admin-detail-label">Invoice ID</div><div class="admin-detail-value" style="font-family:monospace;font-size:12px">${escapeHtml(i.id || "-")}</div></div>
      </div>
      ${i.status === "submitted" ? `
        <div class="admin-actions" style="margin-top:12px">
          <button class="btn btn-accent btn-sm" onclick="approvePayment('${i.id}')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="rejectPayment('${i.id}')">Reject</button>
        </div>` : ""}
    </div>`).join("");
}

async function approveWithdraw(id) {
  try {
    const res = await fetch(`${API_URL}/admin/withdraw/${id}/approve`, { method: "POST" });
    const data = await res.json();
    if (!data.success) { toast(data.message || "Failed to approve", "error"); return; }
    toast("Withdrawal approved", "success");
    await loadAdminData();
  } catch (err) { toast("Server error", "error"); }
}

async function rejectWithdraw(id) {
  try {
    const res = await fetch(`${API_URL}/admin/withdraw/${id}/reject`, { method: "POST" });
    const data = await res.json();
    if (!data.success) { toast(data.message || "Failed to reject", "error"); return; }
    toast("Withdrawal rejected", "info");
    await loadAdminData();
  } catch (err) { toast("Server error", "error"); }
}

async function approvePayment(id) {
  try {
    const res = await fetch(`${API_URL}/admin/payment/${id}/approve`, { method: "POST" });
    const data = await res.json();
    if (!data.success) { toast(data.message || "Failed to approve", "error"); return; }
    toast("Payment approved", "success");
    await loadAdminData();
  } catch (err) { toast("Server error", "error"); }
}

async function rejectPayment(id) {
  try {
    const res = await fetch(`${API_URL}/admin/payment/${id}/reject`, { method: "POST" });
    const data = await res.json();
    if (!data.success) { toast(data.message || "Failed to reject", "error"); return; }
    toast("Payment rejected", "info");
    await loadAdminData();
  } catch (err) { toast("Server error", "error"); }
}

window.approveWithdraw = approveWithdraw;
window.rejectWithdraw = rejectWithdraw;
window.approvePayment = approvePayment;
window.rejectPayment = rejectPayment;

async function loadAdminData() {
  try {
    const [invoices, withdraws] = await Promise.all([loadInvoices(), loadWithdraws()]);
    renderDashboard(invoices, withdraws);
    renderWithdrawals(withdraws);
    renderPayments(invoices);
  } catch (err) {
    console.error("Admin load error:", err);
    ["dashboardRecentPayments", "dashboardRecentWithdrawals", "withdrawalsList", "paymentsList"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '<div class="admin-empty">Failed to load data</div>';
    });
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  protectAdmin();
  const userBox = document.getElementById("adminUserEmail");
  if (userBox) userBox.textContent = getUser() || "admin";
  await loadAdminData();
});
