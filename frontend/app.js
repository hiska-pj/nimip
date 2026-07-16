let walletHub = null;
let pendingChallenge = null;

function getUser(){return localStorage.getItem('user');}
function isLoggedIn(){return !!getUser();}
function $(id){return document.getElementById(id);} 
function shortAddress(a=''){return a ? `${a.slice(0,8)}…${a.slice(-6)}` : '';}

function initWalletHub(){
  if(window.HubApi && !walletHub){
    try { walletHub = new window.HubApi('https://hub.nimiq.com'); } catch(err){ console.error(err); }
  }
}

async function ensureChallenge(force=false){
  if(pendingChallenge && !force) return pendingChallenge;
  const res = await fetch(`${API_URL}/auth/nonce`);
  const data = await res.json();
  if(!res.ok || !data.success) throw new Error(data.message || 'Could not prepare wallet login');
  pendingChallenge = data;
  return pendingChallenge;
}

function setCreateStatus(message='', isError=false){
  const el = $('createInvoiceStatus');
  if(!el) return;
  el.textContent = message;
  el.style.color = isError ? '#ff8a8a' : '';
}

async function connectWallet(){
  setCreateStatus('Opening Nimiq Hub…');
  try {
    initWalletHub();
    if(!walletHub) throw new Error('Nimiq Hub could not be initialized on this page.');
    const challenge = await ensureChallenge();
    const signed = await walletHub.signMessage({ appName: 'Nimiq Invoice Pay', message: challenge.message });
    const address = signed?.signer || '';
    if(!address) throw new Error('No wallet address was returned by Nimiq Hub.');
    setCreateStatus('Verifying wallet…');
    const verifyRes = await fetch(`${API_URL}/auth/verify`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        address,
        label:'',
        publicKey:Array.from(signed.signerPublicKey || []),
        signature:Array.from(signed.signature || []),
        nonce:challenge.nonce,
      })
    });
    const data = await verifyRes.json();
    if(!verifyRes.ok || !data.success) throw new Error(data.message || 'Wallet login failed');
    localStorage.setItem('user', data.token || address);
    localStorage.setItem('role', data.role || 'user');
    localStorage.setItem('walletAddress', address);
    pendingChallenge = null;
    renderAuthHeader();
    bindCreateButton();
    setCreateStatus('Wallet connected. You can create invoices now.');
  } catch(err){
    console.error(err);
    pendingChallenge = null;
    setCreateStatus(err?.message === 'Request was cancelled' ? 'Wallet connection was cancelled.' : (err.message || 'Wallet login failed'), true);
  }
}

function logout(){localStorage.removeItem('user');localStorage.removeItem('role');localStorage.removeItem('walletAddress');renderAuthHeader();bindCreateButton();setCreateStatus('');}

function renderAuthHeader(){
  const header = $('authHeader');
  if(!header) return;
  const user = getUser();
  if(!user){
    header.innerHTML = `<button class="btn primary" id="connectWalletBtn">Connect wallet</button>`;
    $('connectWalletBtn')?.addEventListener('click', connectWallet);
    return;
  }
  header.innerHTML = `<span class="btn">${shortAddress(user)}</span><a class="btn" href="myinvoice.html">My invoices</a><button class="btn" id="logoutBtn">Logout</button>`;
  $('logoutBtn')?.addEventListener('click', logout);
}

function bindCreateButton(){
  const btn = $('createBtn');
  if(!btn) return;
  btn.onclick = async (e) => { e.preventDefault(); await createInvoice(); };
  btn.textContent = isLoggedIn() ? 'Create invoice' : 'Connect wallet to create invoice';
}

async function createInvoice(){
  if(!isLoggedIn()){ await connectWallet(); if(!isLoggedIn()) return; }
  const payload = {
    freelancerName: $('name')?.value.trim(), amount: $('amount')?.value.trim(), currency: $('currency')?.value || 'NIM',
    description: $('description')?.value.trim(), clientName: $('clientName')?.value.trim(), dueDate: $('dueDate')?.value || null,
    receiverAddress: $('walletAddress')?.value.trim(), user: getUser(),
  };
  if(!payload.freelancerName || !payload.amount || !payload.receiverAddress){ setCreateStatus('Please fill business name, amount, and payout wallet.', true); return; }
  const btn = $('createBtn');
  if(btn){ btn.disabled = true; btn.textContent = 'Creating…'; }
  setCreateStatus('Creating your invoice…');
  try{
    const res = await fetch(`${API_URL}/invoice`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
    const data = await res.json();
    if(!res.ok || !data.success) throw new Error(data.message || data.error || 'Failed to create invoice');
    window.location.href = 'myinvoice.html';
  }catch(err){
    console.error(err);
    setCreateStatus(err.message || 'Failed to create invoice', true);
    if(btn){ btn.disabled = false; btn.textContent = 'Create invoice'; }
  }
}

function setupInvoicePreview(){
  const bindings = [
    ['name','previewMerchant', v => v || 'Studio North'], ['clientName','previewClient', v => v || 'Acme Labs'],
    ['description','previewDescription', v => v || 'Brand identity retainer'], ['amount','previewAmount', v => v || '320'],
    ['currency','previewCurrency', v => v || 'NIM'], ['walletAddress','previewWallet', v => v || 'Add payout wallet'], ['dueDate','previewDue', v => v || 'On receipt'],
  ];
  const sync = () => {
    bindings.forEach(([src,target,fmt])=>{ const s=$(src), t=$(target); if(!s||!t) return; t.textContent = fmt((s.value||'').trim()); });
    const merchant = $('name')?.value?.trim() || 'Studio North';
    if($('previewAvatar')) $('previewAvatar').textContent = merchant.charAt(0).toUpperCase();
    if($('currencyPrefix') && $('currency')) $('currencyPrefix').textContent = $('currency').value || 'NIM';
  };
  bindings.forEach(([src]) => $(src)?.addEventListener('input', sync));
  $('currency')?.addEventListener('change', sync); sync();
}

renderAuthHeader();
bindCreateButton();
setupInvoicePreview();
initWalletHub();
