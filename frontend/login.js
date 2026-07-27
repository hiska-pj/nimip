let walletHub = null;
let pendingChallenge = null;

function setStatus(message='', isError=false) {
  const el = document.getElementById('walletLoginStatus');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('error', !!isError);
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

async function ensureChallenge(force=false) {
  if (pendingChallenge && !force) return pendingChallenge;
  const res = await fetch(`${API_URL}/auth/nonce`);
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.message || 'Could not prepare wallet login');
  pendingChallenge = data;
  return pendingChallenge;
}

function initWalletHub() {
  if (window.HubApi) {
    try { walletHub = new window.HubApi('https://hub.nimiq.com'); } catch (err) { console.error(err); }
  }
}

async function login() {
  setStatus('Opening Nimiq Hub...');
  try {
    if (!walletHub) throw new Error('Nimiq Hub could not be initialized on this page.');
    const challenge = await ensureChallenge();
    const signed = await walletHub.signMessage({
      appName: 'Nimiq Invoice Pay',
      message: challenge.message,
    });
    const address = signed?.signer || '';
    if (!address) throw new Error('No wallet address was returned.');
    setStatus('Verifying signature...');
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
    toast('Signed in successfully!', 'success');
    setTimeout(() => window.location.href = '/', 500);
  } catch (err) {
    console.error(err);
    pendingChallenge = null;
    const msg = err?.message === 'Request was cancelled' ? 'Connection cancelled.' : (err?.message || 'Wallet login failed');
    setStatus(msg, true);
    toast(msg, 'error');
    try { await ensureChallenge(true); } catch (_) {}
  }
}

document.getElementById('walletLoginBtn')?.addEventListener('click', login);
initWalletHub();
