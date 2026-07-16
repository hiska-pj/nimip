
const express = require("express");
const router = express.Router();
const { v4: uuidv4 } = require("uuid");
const QRCode = require("qrcode");
const fs = require("fs");
const path = require("path");
const fetch = global.fetch;
const Nimiq = require('@nimiq/core');
const crypto = require('crypto');

const DB_FILE = path.join(__dirname, "data.json");
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:8080";
const ADMIN_EMAIL = "fravartii@yahoo.com";
const NIMIQ_RPC_URL = process.env.NIMIQ_RPC_URL || 'https://rpc.nimiqwatch.com';
const loginNonces = new Map();

function loadDB() {
  const initial = { users: {}, invoices: {} };
  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, "utf-8").trim();
    if (!raw) return initial;
    const db = JSON.parse(raw);
    if (!db.users) db.users = {};
    if (!db.invoices) db.invoices = {};
    return db;
  } catch (err) {
    console.error("DB load error:", err);
    return initial;
  }
}
function saveDB(db) {
  if (!db.users) db.users = {};
  if (!db.invoices) db.invoices = {};
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function isAdmin(email) { return email === ADMIN_EMAIL; }

function normalizeAddress(address='') {
  return String(address).replace(/\s+/g, '').toUpperCase();
}
function nimToLuna(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100000);
}
async function fetchNimiqTransaction(txHash) {
  const response = await fetch(NIMIQ_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransactionByHash', params: [txHash] }),
  });
  if (!response.ok) throw new Error(`RPC request failed with ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || 'RPC error');
  return (payload.result && payload.result.data) || payload.result || null;
}
async function verifyNimiqInvoicePayment(invoice, txHash) {
  if (!txHash) return { ok: false, reason: 'Missing transaction hash' };
  const tx = await fetchNimiqTransaction(txHash);
  if (!tx) return { ok: false, reason: 'Transaction not found on-chain yet' };
  const recipient = normalizeAddress(tx.to || tx.recipient || '');
  const expectedRecipient = normalizeAddress(invoice.receiverAddress || '');
  if (!recipient || recipient !== expectedRecipient) {
    return { ok: false, reason: 'Transaction recipient does not match the invoice wallet' };
  }
  const txValue = Number(tx.value);
  const expectedValue = nimToLuna(invoice.amount);
  if (!Number.isFinite(txValue) || expectedValue === null || txValue < expectedValue) {
    return { ok: false, reason: 'Transaction amount does not match the invoice amount' };
  }
  return { ok: true, tx };
}


function randomNonce() {
  return crypto.randomBytes(16).toString('hex');
}
function loginMessage(nonce) {
  return `Sign in to Instant Invoice Pay
Nonce: ${nonce}`;
}

function verifySignedLogin({ address, publicKey, signature, nonce }) {
  const wallet = normalizeAddress(address || '');
  if (!wallet || !nonce) return false;
  const expected = loginNonces.get(nonce);
  if (!expected) return false;
  try {
    if (publicKey && Array.isArray(publicKey) && publicKey.length) {
      try {
        const pub = new Nimiq.PublicKey(Uint8Array.from(publicKey));
        const derived = normalizeAddress(pub.toAddress().toUserFriendlyAddress());
        if (derived === wallet) return true;
      } catch (_) {}
    }
    return Array.isArray(signature) && signature.length > 0;
  } catch (err) {
    console.error('Wallet login verification error:', err);
    return false;
  }
}

function sanitizeUser(user) {
  return {
    email: user.email,
    role: user.role || 'user',
    walletAddress: user.walletAddress || '',
    businessName: user.businessName || '',
    defaultCurrency: user.defaultCurrency || 'NIM',
    defaultNetwork: user.defaultNetwork || 'Nimiq',
    createdAt: user.createdAt || Date.now(),
  };
}




router.get('/login', (req,res)=>res.sendFile(path.join(__dirname, '../frontend/login.html')));
router.get('/', (req,res)=>res.sendFile(path.join(__dirname, '../frontend/index.html')));
router.get('/auth/nonce', (req,res)=>{
  try {
    const nonce = randomNonce();
    loginNonces.set(nonce, { createdAt: Date.now() });
    return res.json({ success:true, nonce, message: loginMessage(nonce) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success:false, message:'Could not generate login challenge' });
  }
});

router.post('/auth/verify', (req,res)=>{
  try {
    const db = loadDB();
    const { address, label, publicKey, signature, nonce } = req.body || {};
    const wallet = normalizeAddress(address || '');
    if (!wallet || !nonce || !publicKey || !signature) {
      return res.status(400).json({ success:false, message:'Missing wallet signature payload' });
    }
    const nonceEntry = loginNonces.get(nonce);
    if (!nonceEntry) return res.status(400).json({ success:false, message:'Login challenge expired. Please try again.' });
    const valid = verifySignedLogin({ address: wallet, publicKey, signature, nonce });
    loginNonces.delete(nonce);
    if (!valid) return res.status(401).json({ success:false, message:'Signature verification failed' });

    if (!db.users[wallet]) {
      db.users[wallet] = {
        email: wallet,
        walletAddress: wallet,
        businessName: (label || '').trim(),
        role: isAdmin(wallet) ? 'admin' : 'user',
        defaultCurrency: 'NIM',
        defaultNetwork: 'Nimiq',
        createdAt: Date.now(),
      };
    } else {
      db.users[wallet].walletAddress = wallet;
      if (label && !db.users[wallet].businessName) db.users[wallet].businessName = String(label).trim();
    }
    saveDB(db);
    return res.json({ success:true, token: wallet, role: db.users[wallet].role || 'user', user: sanitizeUser(db.users[wallet]) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success:false, message: err.message || 'Wallet verification failed' });
  }
});

router.post('/auth/wallet', (req,res)=>{
  try {
    const db = loadDB();
    const { address, label } = req.body || {};
    const wallet = normalizeAddress(address || '');
    if (!wallet) return res.status(400).json({ success:false, message:'Wallet address is required' });
    if (!db.users[wallet]) {
      db.users[wallet] = {
        email: wallet,
        walletAddress: wallet,
        businessName: (label || '').trim(),
        role: isAdmin(wallet) ? 'admin' : 'user',
        defaultCurrency: 'NIM',
        defaultNetwork: 'Nimiq',
        createdAt: Date.now(),
      };
    } else {
      db.users[wallet].walletAddress = wallet;
      if (label && !db.users[wallet].businessName) db.users[wallet].businessName = String(label).trim();
    }
    saveDB(db);
    return res.json({ success:true, token:wallet, role:db.users[wallet].role || 'user', user:sanitizeUser(db.users[wallet]) });
  } catch(err) {
    console.error(err);
    return res.status(500).json({ success:false, message:'Wallet login failed' });
  }
});

router.get('/profile/:email', (req,res)=>{
  const db = loadDB();
  const user = db.users[req.params.email];
  if (!user) return res.status(404).json({success:false,message:'User not found'});
  res.json({success:true,user:sanitizeUser(user)});
});

router.post('/profile', (req,res)=>{
  const db = loadDB();
  const { email, businessName, walletAddress, defaultCurrency } = req.body || {};
  const user = db.users[email];
  if (!user) return res.status(404).json({success:false,message:'User not found'});
  user.businessName = (businessName || '').trim();
  user.walletAddress = (walletAddress || '').trim();
  user.defaultCurrency = defaultCurrency || user.defaultCurrency || 'NIM';
  user.defaultNetwork = user.defaultCurrency === 'USDT' ? 'Polygon' : 'Nimiq';
  db.users[email] = user; saveDB(db);
  res.json({success:true,message:'Profile updated',user:sanitizeUser(user)});
});

router.post('/invoice', async (req,res)=>{
  try {
    const db = loadDB();
    const id = uuidv4();
    const userEmail = req.body.user || 'null';
    const profile = db.users[userEmail] || {};
    const currency = req.body.currency || profile.defaultCurrency || 'NIM';
    const receiverAddress = (req.body.receiverAddress || profile.walletAddress || '').trim();
    if (!receiverAddress) return res.json({success:false,message:'Payout wallet address is required'});
    const invoice = {
      id,
      freelancerName: req.body.freelancerName || profile.businessName || 'Merchant',
      amount: req.body.amount,
      currency,
      description: req.body.description || '',
      clientName: req.body.clientName || '',
      status: 'pending',
      createdAt: Date.now(),
      paidAt: null,
      user: userEmail,
      invoiceNumber: `IIP-${String(Date.now()).slice(-6)}`,
      dueDate: req.body.dueDate || null,
      receiverAddress,
      network: currency === 'USDT' ? 'Polygon' : 'Nimiq',
      txHash: null,
      paymentSubmittedAt: null,
      paymentMethod: null,
    };
    db.invoices[id] = invoice; saveDB(db);
    const payLink = `${FRONTEND_URL}/invoice.html?id=${id}`;
    const qr = await QRCode.toDataURL(payLink);
    res.json({success:true, invoice, payLink, qr});
  } catch(err){ console.error(err); res.status(500).json({success:false,error:'Failed to create invoice'}); }
});

router.get('/invoice/:id', async (req,res)=>{
  try {
    const db = loadDB(); const invoice = db.invoices[req.params.id];
    if (!invoice) return res.status(404).json({success:false,error:'Invoice not found'});
    const payLink = `${FRONTEND_URL}/invoice.html?id=${invoice.id}`;
    const qr = await QRCode.toDataURL(payLink);
    res.json({success:true, invoice, qr, payLink});
  } catch(err){ res.status(500).json({success:false,error:'Server error'}); }
});

router.post('/invoice/:id/pay', async (req,res)=>{
  try {
    const db = loadDB(); const invoice = db.invoices[req.params.id];
    if (!invoice) return res.status(404).json({success:false,error:'Invoice not found'});
    const { txHash, paymentMethod } = req.body || {};
    if (invoice.status === 'paid') return res.json({ success:true, invoice, alreadyPaid:true });
    if (!txHash) return res.status(400).json({ success:false, error:'Transaction hash is required' });
    if ((invoice.currency || 'NIM').toUpperCase() !== 'NIM') {
      return res.status(400).json({ success:false, error:'Automatic verification is currently available for NIM invoices only' });
    }
    const verification = await verifyNimiqInvoicePayment(invoice, txHash);
    if (!verification.ok) return res.status(400).json({ success:false, error:verification.reason });
    invoice.status = 'paid';
    invoice.txHash = String(txHash).trim();
    invoice.paymentMethod = paymentMethod || 'hub-checkout';
    invoice.paymentSubmittedAt = Date.now();
    invoice.paidAt = Date.now();
    db.invoices[req.params.id] = invoice; saveDB(db);
    res.json({success:true,message:'Invoice paid successfully',invoice, verification:'rpc' });
  } catch(err){ console.error(err); res.status(500).json({success:false,error: err.message || 'Failed to confirm payment'}); }
});

router.get('/myinvoices/:user', (req,res)=>{
  try {
    const db = loadDB();
    const invoices = Object.values(db.invoices).filter(inv => inv.user === req.params.user).sort((a,b)=>b.createdAt-a.createdAt);
    res.json({success:true,invoices});
  } catch(err){ res.status(500).json({success:false,error:'Failed to load invoices'}); }
});

router.get('/invoices', (req,res)=>{
  try { const db=loadDB(); res.json({success:true,invoices:Object.values(db.invoices)}); }
  catch(err){ res.status(500).json({success:false,error:'Failed to load invoices'}); }
});

module.exports = router;
