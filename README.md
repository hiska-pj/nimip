# Nimiq Invoice Pay

Self-custodial invoicing tool for freelancers and businesses built on the Nimiq blockchain.

Sign in with your Nimiq wallet, create an invoice in 30 seconds, share a hosted payment page with your client, and get paid on-chain — no banks or middlemen needed.

## Features

- **Wallet Login** — Sign in with a one-time Nimiq wallet signature, no email or password
- **Invoice Composer** — Create invoices with amount, description, due date, and payout wallet
- **Hosted Checkout Page** — Shareable payment page with QR code for your client
- **On-chain Verification** — Payments verified automatically via Nimiq RPC
- **Self-custodial Payouts** — Payments route directly to the wallet you set on the invoice
- **Dashboard** — Track all your invoices, see who paid

## Stack

- Node.js + Express backend
- Vanilla JS frontend
- Nimiq Hub API for wallet authentication
- Nimiq RPC for on-chain payment verification
- QRCode.js for QR code generation

## Run Locally

### Prerequisites

- Node.js 18+
- npm

### Setup

```bash
git clone https://github.com/zhahahaahaa-netizen/nimip.git
cd nimip
npm install
```

### Environment Variables

Copy the example env file and fill in your values:

```bash
cp backend/.env.example backend/.env
```

### Start

```bash
node backend/server.js
```

Open http://localhost:5000 in your browser.

## Deploy to VPS

```bash
# Install dependencies
sudo apt update && sudo apt install -y nodejs npm nginx
sudo npm install -g pm2

# Start app
pm2 start backend/server.js --name nimip
pm2 save
pm2 startup

# Configure Nginx reverse proxy on port 80 -> 5000
# Then get SSL with certbot
sudo certbot --nginx -d yourdomain.com
```

## License

MIT
