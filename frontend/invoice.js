const id = new URLSearchParams(window.location.search).get("id");

const invoiceCard = document.getElementById("invoiceCard");
const qrImage = document.getElementById("qrImage");
const receiverAddressInput = document.getElementById("receiverAddressInput");
const copyAddressBtn = document.getElementById("copyAddressBtn");
const payNowBtn = document.getElementById("payNowBtn");
const paymentProgressCard = document.getElementById("paymentProgressCard");
const progressTitle = document.getElementById("progressTitle");
const progressBody = document.getElementById("progressBody");

let currentInvoice = null;
let paymentUri = "";
let hubCheckout = null;
let paymentInFlight = false;

function escapeHtml(str = "") {
  return String(str).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}
function formatDate(ts) {
  if (!ts) return "-";
  try { return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return "-"; }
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
function getStatusBadge(status) {
  const safe = (status || "pending").toLowerCase();
  const cls = safe === "paid" ? "badge-paid" : "badge-pending";
  return `<span class="badge ${cls}">${safe}</span>`;
}
function setProgress(title = '', body = '', visible = false) {
  if (!paymentProgressCard) return;
  paymentProgressCard.style.display = visible ? 'flex' : 'none';
  if (progressTitle) progressTitle.textContent = title;
  if (progressBody) progressBody.textContent = body;
}
function showError(message) {
  setProgress('Payment failed', message, true);
  payNowBtn.disabled = false;
  paymentInFlight = false;
  toast(message, 'error');
}
function initHub() {
  if (window.HubApi) {
    try { hubCheckout = new window.HubApi('https://hub.nimiq.com'); }
    catch (err) { console.error('Failed to initialize HubApi', err); }
  }
}
async function generatePaymentQr(invoice) {
  const message = `${invoice.invoiceNumber || invoice.id} | ${invoice.description || "Invoice payment"}`;
  paymentUri = `nimiq:${invoice.receiverAddress}?amount=${encodeURIComponent(invoice.amount)}&message=${encodeURIComponent(message)}`;
  const qrData = await QRCode.toDataURL(paymentUri, { width: 280, margin: 1 });
  qrImage.src = qrData;
  qrImage.style.display = "block";
}

function renderInvoice(invoice) {
  const paid = invoice.status === "paid";
  invoiceCard.innerHTML = `
    <div class="inv-status-row">
      ${getStatusBadge(invoice.status)}
      <div class="inv-id-badge">${escapeHtml(invoice.invoiceNumber || `#${invoice.id.slice(0, 8)}`)}</div>
    </div>
    <div class="inv-hero">
      <div class="inv-avatar">${escapeHtml((invoice.freelancerName || "F")[0].toUpperCase())}</div>
      <div>
        <h1>${escapeHtml(invoice.freelancerName || "Freelancer")}</h1>
        <p>${escapeHtml(invoice.description || "Invoice payment")}</p>
      </div>
    </div>
    <div class="inv-amount-display">
      <div class="inv-amount-num">${escapeHtml(invoice.amount || "0")}</div>
      <div class="inv-amount-currency">${escapeHtml(invoice.currency || "NIM")}</div>
    </div>
    <div class="inv-info-grid">
      <div class="inv-info-cell">
        <span class="inv-info-label">Status</span>
        <div class="inv-info-value">${escapeHtml(invoice.status)}</div>
      </div>
      <div class="inv-info-cell">
        <span class="inv-info-label">Network</span>
        <div class="inv-info-value">${escapeHtml(invoice.network || "Nimiq")}</div>
      </div>
      <div class="inv-info-cell">
        <span class="inv-info-label">Created</span>
        <div class="inv-info-value">${escapeHtml(formatDate(invoice.createdAt))}</div>
      </div>
      <div class="inv-info-cell">
        <span class="inv-info-label">Due</span>
        <div class="inv-info-value">${escapeHtml(invoice.dueDate || "On receipt")}</div>
      </div>
      <div class="inv-info-cell inv-info-full">
        <span class="inv-info-label">Receiver Address</span>
        <div class="inv-info-value" style="font-family:monospace;font-size:13px">${escapeHtml(invoice.receiverAddress || "-")}</div>
      </div>
      ${invoice.txHash ? `<div class="inv-info-cell inv-info-full"><span class="inv-info-label">Transaction</span><div class="inv-info-value" style="font-family:monospace;font-size:12px;word-break:break-all">${escapeHtml(invoice.txHash)}</div></div>` : ""}
      ${invoice.paidAt ? `<div class="inv-info-cell inv-info-full"><span class="inv-info-label">Paid At</span><div class="inv-info-value">${escapeHtml(formatDate(invoice.paidAt))}</div></div>` : ""}
    </div>
    ${paid
      ? `<div class="inv-banner paid">Payment verified on-chain and recorded for this invoice.</div>`
      : `<div class="inv-banner pending">Use the payment button to pay this invoice. It will switch to <b>Paid</b> after the transaction is verified on the Nimiq blockchain.</div>`
    }
  `;
  receiverAddressInput.value = invoice.receiverAddress || "";
  payNowBtn.disabled = paid;
  payNowBtn.innerHTML = paid
    ? 'Invoice Already Paid'
    : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><path d="M1 10h22"/></svg> Pay Now`;
  if (paid) setProgress('', '', false);
}

async function verifyPayment(txHash, paymentMethod = 'hub-checkout') {
  setProgress('Verifying payment...', 'Checking the transaction on the Nimiq blockchain.', true);
  const res = await fetch(`${API_URL}/invoice/${currentInvoice.id}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ txHash, paymentMethod })
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not verify the transaction');
  currentInvoice = data.invoice;
  renderInvoice(currentInvoice);
  toast('Payment verified successfully!', 'success');
}

async function openPayment() {
  if (!currentInvoice || currentInvoice.status === 'paid' || paymentInFlight) return;
  if ((currentInvoice.currency || 'NIM').toUpperCase() !== 'NIM') {
    showError('Automatic verification is only available for NIM invoices.');
    return;
  }
  paymentInFlight = true;
  payNowBtn.disabled = true;
  setProgress('Opening payment...', 'Complete the payment in the Nimiq checkout window.', true);
  try {
    if (!hubCheckout) throw new Error('Nimiq checkout is not available on this page.');
    const lunaValue = Math.round(Number(currentInvoice.amount) * 100000);
    if (!Number.isFinite(lunaValue) || lunaValue <= 0) throw new Error('Invalid invoice amount');
    const result = await hubCheckout.checkout({
      appName: currentInvoice.freelancerName || 'Nimiq Invoice Pay',
      recipient: currentInvoice.receiverAddress,
      value: lunaValue,
      extraData: `${currentInvoice.invoiceNumber || currentInvoice.id}`,
    });
    if (!result?.hash) throw new Error('No transaction hash returned.');
    await verifyPayment(result.hash, 'hub-checkout');
  } catch (err) {
    console.error(err);
    const msg = err?.message || 'Payment cancelled or failed.';
    showError(msg === 'Request was cancelled' ? 'Payment cancelled.' : msg);
  } finally {
    if (currentInvoice?.status !== 'paid') {
      payNowBtn.disabled = false;
    }
    paymentInFlight = false;
  }
}

async function loadInvoice() {
  if (!id) { invoiceCard.innerHTML = `<div class="invoice-error">Missing invoice ID. <a href="/" style="color:var(--accent-light);margin-left:4px">Go home</a></div>`; return; }
  const res = await fetch(`${API_URL}/invoice/${id}`);
  const data = await res.json();
  if (!data.success || !data.invoice) { invoiceCard.innerHTML = `<div class="invoice-error">Invoice not found. <a href="/" style="color:var(--accent-light);margin-left:4px">Go home</a></div>`; return; }
  currentInvoice = data.invoice;
  renderInvoice(currentInvoice);
  await generatePaymentQr(currentInvoice);
}

copyAddressBtn?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(receiverAddressInput.value || '');
    copyAddressBtn.textContent = 'Copied!';
    copyAddressBtn.classList.add('copy-success');
    setTimeout(() => { copyAddressBtn.textContent = 'Copy'; copyAddressBtn.classList.remove('copy-success'); }, 1500);
  } catch { toast('Failed to copy', 'error'); }
});
payNowBtn?.addEventListener('click', openPayment);
initHub();
loadInvoice().catch((err) => {
  console.error(err);
  invoiceCard.innerHTML = `<div class="invoice-error">Could not load invoice. <a href="/" style="color:var(--accent-light);margin-left:4px">Go home</a></div>`;
});
