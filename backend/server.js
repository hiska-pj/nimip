const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
require("dotenv").config();

const routes = require("./routes");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*"
  }
});

app.use(cors());
app.use(express.json());

// serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend')));

// clean URLs (no .html)
const fs = require("fs");
const frontendDir = path.join(__dirname, '../frontend');
["index", "login", "register", "invoice", "myinvoice", "admin"].forEach(page => {
  app.get(`/${page}`, (req, res) => {
    res.sendFile(path.join(frontendDir, `${page}.html`));
  });
});

// make socket available in routes
app.use((req, res, next) => {
  req.io = io;
  next();
});

app.use("/", routes);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});