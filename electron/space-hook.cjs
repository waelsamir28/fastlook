"use strict";

// ---------------------------------------------------------------------------
// Global Space-bar quick preview (item: "الاختصار العالمي = مسطرة").
//
// A passive low-level keyboard listener (uiohook-napi, N-API prebuilt — no
// compiler needed) watches for a bare Space press. When it fires we ask a
// persistent hidden PowerShell helper which file is selected in the foreground
// Explorer window; if there is one, the floating preview opens — even while
// the main window is hidden (app resident in the tray).
//
// The hook NEVER swallows the key: Space keeps working normally everywhere.
// Everything degrades gracefully when the module or PowerShell is missing.
// ---------------------------------------------------------------------------
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

let uiohook = null;
let listenerStarted = false;
let ps = null;
let psBusy = false;
let psWaiters = [];
let enabled = false;
let onPreviewPath = () => {};
let log = () => {};

function tryLoadUiohook() {
  if (uiohook !== null) return uiohook;
  try {
    uiohook = require("uiohook-napi");
  } catch (err) {
    uiohook = false;
    log("warn", "uiohook-napi unavailable: " + err.message);
  }
  return uiohook;
}

function psScriptPath() {
  return path.join(__dirname, "explorer-helper.ps1");
}

function ensureHelper() {
  if (ps && ps.exitCode === null) return ps;
  try {
    ps = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", psScriptPath()],
      { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }
    );
    ps.stdout.setEncoding("utf-8");
    ps.stdout.on("data", (chunk) => {
      const lines = chunk.split(/\r?\n/).filter((l) => l.length);
      for (const line of lines) {
        const waiter = psWaiters.shift();
        if (waiter) waiter(line);
      }
    });
    ps.on("exit", () => {
      ps = null;
      psWaiters = [];
    });
    // Warm the helper (compiles Add-Type once) so the first Space is fast.
    query("PING").catch(() => {});
  } catch (err) {
    ps = null;
    log("warn", "powershell helper failed: " + err.message);
  }
  return ps;
}

function query(cmd, timeoutMs = 2500) {
  if (!ensureHelper()) return Promise.resolve("");
  if (psBusy) return Promise.resolve(""); // one query at a time
  psBusy = true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      psBusy = false;
      const i = psWaiters.indexOf(waiter);
      if (i >= 0) psWaiters.splice(i, 1);
      resolve("");
    }, timeoutMs);
    const waiter = (line) => {
      clearTimeout(timer);
      psBusy = false;
      resolve(line);
    };
    psWaiters.push(waiter);
    try {
      ps.stdin.write(cmd + "\n");
    } catch {
      clearTimeout(timer);
      psBusy = false;
      psWaiters = [];
      resolve("");
    }
  });
}

async function handleSpace() {
  if (!enabled) return;
  const ans = await query("SELECTION");
  if (!ans || ans.startsWith("MULTI:")) return; // nothing / multiple selected
  const p = ans.trim();
  if (!p || !fs.existsSync(p)) return;
  const st = fs.statSync(p);
  if (st.isDirectory()) return; // files only — folders open in the main app
  onPreviewPath(p);
}

function start({ enable, callback, logger }) {
  onPreviewPath = callback || onPreviewPath;
  log = logger || log;
  enabled = !!enable && process.platform === "win32";
  if (!enabled) {
    stopListener();
    return false;
  }
  const mod = tryLoadUiohook();
  if (!mod) return false;
  if (!listenerStarted) {
    try {
      mod.uiohook.on("keydown", (e) => {
        if (!enabled) return;
        // Bare Space only (no Ctrl / Alt / Meta; Shift+Space is still space).
        const k = e.key;
        const isSpace = e.keycode === 32 || k === " " || k === "Space" || k === "space";
        if (!isSpace) return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        handleSpace();
      });
      mod.uiohook.start();
      listenerStarted = true;
      log("info", "space preview hook started");
    } catch (err) {
      log("warn", "space hook failed: " + err.message);
      return false;
    }
  }
  // Pre-warm the PowerShell helper so the first press is responsive.
  ensureHelper();
  return true;
}

function stopListener() {
  // The hook stays registered but `enabled=false` makes it a no-op —
  // restarting libuiohook mid-session is unreliable, so we just gate it.
  enabled = false;
}

function setEnabled(enable) {
  if (enable && process.platform === "win32") return start({ enable: true });
  enabled = false;
  return false;
}

function stop() {
  enabled = false;
  try {
    if (ps) ps.kill();
  } catch { /* ignore */ }
  ps = null;
}

module.exports = { start, setEnabled, stop };
