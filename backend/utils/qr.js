const QRCode = require("qrcode");

async function generateQR(link) {
  return await QRCode.toDataURL(link);
}

module.exports = { generateQR };