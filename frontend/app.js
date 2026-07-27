let walletHub = null;
let pendingChallenge = null;

function getUser(){ return localStorage.getItem('user'); }
function isLoggedIn(){ return !!getUser(); }
function $(id){ return document.getElementById(id); }
function shortAddress(a=''){ return a ? `${a.slice(0,8)}...${a.slice(-6)}` : ''; }

function toast(message, type='info') {
  const container = $('toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(20px)'; setTimeout(() => el.remove(), 300); }, 3500);
}

function initWalletHub() {
  if (window.HubApi && !walletHub) {
    try { walletHub = new window.HubApi('https://hub.nimiq.com'); } catch(err) { console.error(err); }
  }
}

async function ensureChallenge(force=false) {
  if (pendingChallenge && !force) return pendingChallenge;
  const res = await fetch(`${API_URL}/auth/nonce`);
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.message || 'Could not prepare wallet login');
  pendingChallenge = data;
  return pendingChallenge;
}

function setCreateStatus(message='', isError=false) {
  const el = $('createInvoiceStatus');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('error', isError);
}

async function connectWallet() {
  setCreateStatus('Opening Nimiq Hub...');
  try {
    initWalletHub();
    if (!walletHub) throw new Error('Nimiq Hub could not be initialized on this page.');
    const challenge = await ensureChallenge();
    const signed = await walletHub.signMessage({ appName: 'Nimiq Invoice Pay', message: challenge.message });
    const address = signed?.signer || '';
    if (!address) throw new Error('No wallet address returned.');
    setCreateStatus('Verifying wallet...');
    const verifyRes = await fetch(`${API_URL}/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        label: '',
        publicKey: Array.from(signed.signerPublicKey || []),
        signature: Array.from(signed.signature || []),
        nonce: challenge.nonce,
      })
    });
    const data = await verifyRes.json();
    if (!verifyRes.ok || !data.success) throw new Error(data.message || 'Wallet login failed');
    localStorage.setItem('user', data.token || address);
    localStorage.setItem('role', data.role || 'user');
    localStorage.setItem('walletAddress', address);
    pendingChallenge = null;
    renderAuthHeader();
    bindCreateButton();
    toast('Wallet connected successfully', 'success');
    setCreateStatus('');
  } catch(err) {
    console.error(err);
    pendingChallenge = null;
    const msg = err?.message === 'Request was cancelled' ? 'Connection cancelled.' : (err.message || 'Wallet login failed');
    setCreateStatus(msg, true);
    toast(msg, 'error');
  }
}

function logout() {
  localStorage.removeItem('user');
  localStorage.removeItem('role');
  localStorage.removeItem('walletAddress');
  renderAuthHeader();
  bindCreateButton();
  setCreateStatus('');
  toast('Logged out', 'info');
}

function renderAuthHeader() {
  const header = $('authHeader');
  if (!header) return;
  const user = getUser();
  if (!user) {
    header.innerHTML = `<button class="btn btn-accent" id="connectWalletBtn">Connect Wallet</button>`;
    $('connectWalletBtn')?.addEventListener('click', connectWallet);
    return;
  }
  header.innerHTML = `
    <span class="btn btn-ghost">${shortAddress(user)}</span>
    <a class="btn btn-ghost" href="myinvoice">Dashboard</a>
    <button class="btn btn-ghost" id="logoutBtn">Logout</button>
  `;
  $('logoutBtn')?.addEventListener('click', logout);
}

function bindCreateButton() {
  const btn = $('createBtn');
  if (!btn) return;
  btn.onclick = async (e) => { e.preventDefault(); await createInvoice(); };
  btn.textContent = isLoggedIn() ? 'Create Invoice' : 'Connect Wallet to Create';
}

async function createInvoice() {
  if (!isLoggedIn()) { await connectWallet(); if (!isLoggedIn()) return; }
  const payload = {
    freelancerName: $('name')?.value.trim(),
    amount: $('amount')?.value.trim(),
    currency: $('currency')?.value || 'NIM',
    description: $('description')?.value.trim(),
    clientName: $('clientName')?.value.trim(),
    dueDate: $('dueDate')?.value || null,
    receiverAddress: $('walletAddress')?.value.trim(),
    user: getUser(),
  };
  if (!payload.freelancerName || !payload.amount || !payload.receiverAddress) {
    setCreateStatus('Please fill business name, amount, and payout wallet.', true);
    return;
  }
  const btn = $('createBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Creating...'; }
  setCreateStatus('Creating your invoice...');
  try {
    const res = await fetch(`${API_URL}/invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || data.error || 'Failed to create invoice');
    toast('Invoice created successfully!', 'success');
    window.location.href = 'myinvoice';
  } catch(err) {
    console.error(err);
    setCreateStatus(err.message || 'Failed to create invoice', true);
    toast(err.message || 'Failed to create invoice', 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Create Invoice'; }
  }
}

function setupInvoicePreview() {
  const bindings = [
    ['name', 'previewMerchant', v => v || 'Studio North'],
    ['clientName', 'previewClient', v => v || 'Acme Labs'],
    ['description', 'previewDescription', v => v || 'Description'],
    ['amount', 'previewAmount', v => v || '0'],
    ['currency', 'previewCurrency', v => v || 'NIM'],
    ['walletAddress', 'previewWallet', v => v || 'Not set'],
    ['dueDate', 'previewDue', v => v || 'On receipt'],
  ];
  const sync = () => {
    bindings.forEach(([src, target, fmt]) => {
      const s = $(src), t = $(target);
      if (!s || !t) return;
      t.textContent = fmt((s.value || '').trim());
    });
    const merchant = $('name')?.value?.trim() || 'S';
    if ($('previewAvatar')) $('previewAvatar').textContent = merchant.charAt(0).toUpperCase();
    if ($('currencyPrefix') && $('currency')) $('currencyPrefix').textContent = $('currency').value || 'NIM';
  };
  bindings.forEach(([src]) => $(src)?.addEventListener('input', sync));
  $('currency')?.addEventListener('change', sync);
  sync();
}

renderAuthHeader();
bindCreateButton();
setupInvoicePreview();
initWalletHub();
