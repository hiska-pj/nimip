function getUser() { return localStorage.getItem('user'); }
function getRole() { return localStorage.getItem('role') || ''; }

function logout() {
  localStorage.removeItem('user');
  localStorage.removeItem('role');
  localStorage.removeItem('walletAddress');
  window.location.href = '/';
}

function shortAddress(a) {
  if (!a) return '-';
  return a.length > 18 ? a.slice(0, 10) + '...' + a.slice(-6) : a;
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

function copyInvoiceLink(id) {
  const link = `${window.location.origin}/invoice?id=${id}`;
  navigator.clipboard.writeText(link).then(() => {
    toast('Invoice link copied to clipboard', 'success');
  }).catch(() => {
    toast('Failed to copy link', 'error');
  });
}

function statCard(label, value, accent='') {
  return `<div class="stat-card ${accent} animate-scale-in"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`;
}

function badgeClass(status) {
  const s = (status || '').toLowerCase();
  if (s === 'paid') return 'badge-paid';
  if (s === 'pending') return 'badge-pending';
  if (s === 'rejected') return 'badge-rejected';
  if (s === 'submitted') return 'badge-submitted';
  return 'badge-neutral';
}

async function loadMyInvoices() {
  const user = getUser();
  if (!user) { window.location.href = '/'; return; }

  const navActions = document.getElementById('navActions');
  if (navActions) {
    navActions.innerHTML = `
      <span class="btn btn-ghost">${shortAddress(user)}</span>
      ${getRole() === 'admin' ? '<a class="btn btn-ghost" href="admin">Admin</a>' : ''}
      <button class="btn btn-ghost" onclick="logout()">Logout</button>
    `;
  }

  const res = await fetch(`${API_URL}/myinvoices/${encodeURIComponent(user)}`);
  const data = await res.json();
  const container = document.getElementById('invoiceList');

  if (!data.success || !data.invoices) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">&#9888;</div><h3>Failed to load invoices</h3><p>Please try refreshing the page.</p></div>`;
    return;
  }

  const invoices = data.invoices;
  const paid = invoices.filter(i => i.status === 'paid');
  const pending = invoices.filter(i => i.status === 'pending');
  const revenue = paid.reduce((sum, i) => sum + Number(i.amount || 0), 0);

  document.getElementById('statsSummary').innerHTML = [
    statCard('Total Invoices', invoices.length),
    statCard('Pending', pending.length),
    statCard('Paid', paid.length, 'accent'),
    statCard('Revenue', revenue || 0),
  ].join('');

  if (invoices.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">&#128196;</div>
        <h3>No invoices yet</h3>
        <p>Create your first invoice to start accepting payments.</p>
        <a class="btn btn-accent" href="/">Create Invoice</a>
      </div>`;
    return;
  }

  container.innerHTML = invoices.map(inv => {
    const date = new Date(inv.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const time = new Date(inv.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return `
      <div class="invoice-row">
        <div class="invoice-row-main">
          <div class="invoice-row-title">
            <h3>${inv.freelancerName || 'Invoice'}</h3>
            <span class="badge ${badgeClass(inv.status)}">${inv.status}</span>
          </div>
          <div class="invoice-row-meta">
            <span>${inv.amount} ${inv.currency}</span>
            <span>${inv.invoiceNumber || inv.id.slice(0,8)}</span>
            <span>${inv.clientName || inv.description || ''}</span>
            <span>${date} ${time}</span>
          </div>
        </div>
        <div class="invoice-row-actions">
          <a class="btn btn-ghost btn-sm" href="invoice?id=${inv.id}">Open</a>
          <button class="btn btn-ghost btn-sm" onclick="copyInvoiceLink('${inv.id}')">Copy Link</button>
        </div>
      </div>`;
  }).join('');
}

loadMyInvoices().catch(console.error);
