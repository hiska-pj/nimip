const id = new URLSearchParams(window.location.search).get("id");

const invoiceCard = document.getElementById("invoiceCard");
const qrImage = document.getElementById("qrImage");
const receiverAddressInput = document.getElementById("receiverAddressInput");
const copyAddressBtn = document.getElementById("copyAddressBtn");
const payNowBtn = document.getElementById("payNowBtn");
const paymentProgressCard = document.getElementById("paymentProgressCard");

let currentInvoice = null;
let paymentUri = "";
let hubCheckout = null;
let paymentInFlight = false;

function escapeHtml(str = "") {
  return String(str).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}
function formatDate(ts) { if (!ts) return "-"; try { return new Date(ts).toLocaleString(); } catch { return "-"; } }
function getStatusBadge(status) {
  const safe = (status || "pending").toLowerCase();
  if (safe === "paid") return `<div class="invoice-status-pill paid">Paid</div>`;
  return `<div class="invoice-status-pill pending">Pending</div>`;
}
function setProgress(title = '', body = '', visible = false) {
  if (!paymentProgressCard) return;
  paymentProgressCard.hidden = !visible;
  paymentProgressCard.style.display = visible ? 'flex' : 'none';
  const strong = paymentProgressCard.querySelector('strong');
  const p = paymentProgressCard.querySelector('p');
  if (strong) strong.textContent = title;
  if (p) p.textContent = body;
}
function showError(message) {
  setProgress('Payment failed', message, true);
  payNowBtn.disabled = false;
  paymentInFlight = false;
}
function initHub() {
  if (window.HubApi) {
    try {
      hubCheckout = new window.HubApi('https://hub.nimiq.com');
    } catch (err) {
      console.error('Failed to initialize HubApi', err);
    }
  }
}
async function generatePaymentQr(invoice) {
  const message = `${invoice.invoiceNumber || invoice.id} | ${invoice.description || "Invoice payment"}`;
  paymentUri = `nimiq:${invoice.receiverAddress}?amount=${encodeURIComponent(invoice.amount)}&message=${encodeURIComponent(message)}`;
  const qrData = await QRCode.toDataURL(paymentUri, { width: 320, margin: 1 });
  qrImage.src = qrData;
  qrImage.style.display = "block";
}
function renderInvoice(invoice) {
  const paid = invoice.status === "paid";
  invoiceCard.innerHTML = `
    <div class="invoice-status-row">
      ${getStatusBadge(invoice.status)}
      <div class="invoice-mini-id">${escapeHtml(invoice.invoiceNumber || `#${invoice.id.slice(0, 8)}`)}</div>
    </div>
    <div class="invoice-hero">
      <div class="invoice-avatar">${escapeHtml((invoice.freelancerName || "F")[0].toUpperCase())}</div>
      <div class="invoice-hero-text">
        <h1>${escapeHtml(invoice.freelancerName || "Freelancer")}</h1>
        <p>${escapeHtml(invoice.description || "Invoice payment")}</p>
      </div>
    </div>
    <div class="invoice-amount-card">
      <div class="invoice-amount">${escapeHtml(invoice.amount || "0")}</div>
      <div class="invoice-currency">${escapeHtml(invoice.currency || "NIM")}</div>
    </div>
    <div class="invoice-info-grid">
      <div class="invoice-info-item"><span>Status</span><strong>${escapeHtml(invoice.status)}</strong></div>
      <div class="invoice-info-item"><span>Network</span><strong>${escapeHtml(invoice.network || "Nimiq")}</strong></div>
      <div class="invoice-info-item"><span>Created</span><strong>${escapeHtml(formatDate(invoice.createdAt))}</strong></div>
      <div class="invoice-info-item"><span>Due</span><strong>${escapeHtml(invoice.dueDate || "On receipt")}</strong></div>
      <div class="invoice-info-item full"><span>Receiver address</span><strong>${escapeHtml(invoice.receiverAddress || "-")}</strong></div>
      ${invoice.txHash ? `<div class="invoice-info-item full"><span>Payment reference</span><strong class="tx-hash">${escapeHtml(invoice.txHash)}</strong></div>` : ""}
      ${invoice.paidAt ? `<div class="invoice-info-item full"><span>Paid at</span><strong>${escapeHtml(formatDate(invoice.paidAt))}</strong></div>` : ""}
    </div>
    ${paid ? `<div class="invoice-banner success">Payment verified on-chain and recorded for this invoice.</div>` : `<div class="invoice-banner pending">Use the payment button to pay this invoice. It will only switch to <b>Paid</b> after the returned transaction hash is verified against the Nimiq blockchain.</div>`}
  `;
  receiverAddressInput.value = invoice.receiverAddress || "";
  payNowBtn.disabled = paid;
  payNowBtn.textContent = paid ? "Invoice already paid" : (invoice.currency === 'NIM' ? 'Open in Nimiq Pay' : `Pay ${invoice.currency}`);
  if (paid) setProgress('', '', false);
}
async function verifyPayment(txHash, paymentMethod = 'hub-checkout') {
  setProgress('Verifying payment…', 'Checking the transaction hash on the Nimiq RPC and updating the invoice.', true);
  const res = await fetch(`${API_URL}/invoice/${currentInvoice.id}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ txHash, paymentMethod })
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not verify the transaction');
  currentInvoice = data.invoice;
  renderInvoice(currentInvoice);
}
async function openPayment() {
  if (!currentInvoice || currentInvoice.status === 'paid' || paymentInFlight) return;
  if ((currentInvoice.currency || 'NIM').toUpperCase() !== 'NIM') {
    showError('This build only supports automatic verification for NIM invoices.');
    return;
  }
  paymentInFlight = true;
  payNowBtn.disabled = true;
  setProgress('Opening payment…', 'Complete the payment in the Nimiq checkout window. The invoice will update after the transaction hash is returned.', true);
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
    if (!result?.hash) throw new Error('The wallet did not return a transaction hash.');
    await verifyPayment(result.hash, 'hub-checkout');
  } catch (err) {
    console.error(err);
    const msg = err?.message || 'Payment was cancelled or could not be completed.';
    showError(msg === 'Request was cancelled' ? 'Payment cancelled before it was sent.' : msg);
    return;
  } finally {
    if (currentInvoice?.status !== 'paid') {
      payNowBtn.disabled = false;
    }
    paymentInFlight = false;
  }
}
async function loadInvoice() {
  if (!id) { invoiceCard.innerHTML = `<div class="invoice-error">Missing invoice id</div>`; return; }
  const res = await fetch(`${API_URL}/invoice/${id}`);
  const data = await res.json();
  if (!data.success || !data.invoice) { invoiceCard.innerHTML = `<div class="invoice-error">Invoice not found</div>`; return; }
  currentInvoice = data.invoice;
  renderInvoice(currentInvoice);
  await generatePaymentQr(currentInvoice);
}
copyAddressBtn?.addEventListener('click', async () => {
  await navigator.clipboard.writeText(receiverAddressInput.value || '');
  copyAddressBtn.textContent = 'Copied';
  setTimeout(() => copyAddressBtn.textContent = 'Copy', 1200);
});
payNowBtn?.addEventListener('click', openPayment);
initHub();
loadInvoice().catch((err) => {
  console.error(err);
  invoiceCard.innerHTML = `<div class="invoice-error">Could not load invoice.</div>`;
});
