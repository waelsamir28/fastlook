"use strict";

// ---------------------------------------------------------------------------
// Tiny file logger (userData/logs/app.log) + in-memory ring buffer.
// The Settings screen can read the tail through the log:tail IPC channel.
// ---------------------------------------------------------------------------
const fs = require("fs");
const path = require("path");

const RING_MAX = 300;
const ring = [];
let logFile = null;

function init(userDataDir) {
  try {
    const dir = path.join(userDataDir, "logs");
    fs.mkdirSync(dir, { recursive: true });
    logFile = path.join(dir, "app.log");
  } catch {
    logFile = null;
  }
}

function log(level, message) {
  const line = `${new Date().toISOString()} [${level}] ${String(message)}`;
  ring.push(line);
  if (ring.length > RING_MAX) ring.shift();
  if (logFile) {
    try {
      const st = fs.existsSync(logFile) ? fs.statSync(logFile) : null;
      if (st && st.size > 1024 * 1024) fs.writeFileSync(logFile, ""); // rotate at 1MB
      fs.appendFileSync(logFile, line + "\n");
    } catch { /* ignore */ }
  }
  if (level === "error") console.error(line);
}

function tail(lines = 120) {
  if (logFile && fs.existsSync(logFile)) {
    try {
      const all = fs.readFileSync(logFile, "utf-8").split("\n").filter(Boolean);
      return all.slice(-lines);
    } catch { /* fall through */ }
  }
  return ring.slice(-lines);
}

module.exports = { init, log, tail };
