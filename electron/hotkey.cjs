"use strict";

// Global quick-preview hotkey (item 6). When the combo fires we grab the file
// currently selected in Explorer (or any app that supports Ctrl+C file copy)
// through the clipboard's CF_HDROP ("FileNameW") and open it in the floating
// preview. A persistent PowerShell keeps SendKeys warm so the grab is fast.
const { globalShortcut, clipboard } = require("electron");
const { execFile, spawn } = require("node:child_process");

const PS_SEND = '[System.Windows.Forms.SendKeys]::SendWait("^c")';
const GRAB_DELAY_MS = 150;

let ps = null;
let grabbing = false;

function ensurePowerShell() {
  if (ps && !ps.killed) return ps;
  try {
    ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", "-"], {
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
    });
    ps.stdin.write("Add-Type -AssemblyName System.Windows.Forms\n");
    ps.on("error", () => { ps = null; });
    ps.on("exit", () => { ps = null; });
    return ps;
  } catch {
    ps = null;
    return null;
  }
}

function signalCopy() {
  const proc = ensurePowerShell();
  if (proc && proc.stdin && proc.stdin.writable) {
    try {
      proc.stdin.write(`${PS_SEND}\n`);
      return;
    } catch {
      ps = null;
    }
  }
  // Fallback: a one-shot invocation (slower, but still works).
  try {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-STA", "-Command", `Add-Type -AssemblyName System.Windows.Forms; ${PS_SEND}`],
      { windowsHide: true },
      () => {},
    );
  } catch { /* nothing we can do */ }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Read a CF_HDROP clipboard payload as one or more absolute paths. */
function readClipboardFiles() {
  const out = [];
  try {
    const buf = clipboard.readBuffer("FileNameW");
    if (buf && buf.length >= 2) {
      const text = buf.toString("utf16le");
      for (const p of text.split(/\0+/)) {
        if (p && (/^[\\/]/.test(p) || /^[A-Za-z]:[\\/]/.test(p))) out.push(p);
      }
    }
  } catch { /* format not present */ }
  if (!out.length) {
    try {
      const ansi = clipboard.readBuffer("FileName");
      if (ansi && ansi.length) {
        const text = ansi.toString("latin1");
        for (const p of text.split(/\0+/)) {
          if (p && (/^[\\/]/.test(p) || /^[A-Za-z]:[\\/]/.test(p))) out.push(p);
        }
      }
    } catch { /* ignore */ }
  }
  return out;
}

function snapshotClipboard() {
  const snap = { has: false, text: null, html: null, image: null, files: null };
  try {
    snap.text = clipboard.readText();
    snap.html = clipboard.readHTML();
    snap.image = clipboard.readImage();
    const files = clipboard.readBuffer("FileNameW");
    snap.files = files && files.length ? Buffer.from(files) : null;
    snap.has = snap.text !== "" || snap.html !== "" || !snap.image.isEmpty() || !!snap.files;
  } catch { /* ignore */ }
  return snap;
}

function restoreClipboard(snap) {
  try {
    if (!snap.has) {
      clipboard.clear();
      return;
    }
    clipboard.clear();
    if (snap.text) clipboard.writeText(snap.text);
    if (snap.html) clipboard.writeHTML(snap.html);
    if (snap.image && !snap.image.isEmpty()) clipboard.writeImage(snap.image);
    if (snap.files) clipboard.writeBuffer("FileNameW", snap.files);
  } catch { /* ignore */ }
}

/** Copy the foreground selection and resolve its first file path (or null). */
async function grabSelectedFile() {
  if (process.platform !== "win32" || grabbing) return null;
  grabbing = true;
  try {
    const snap = snapshotClipboard();
    signalCopy();
    await sleep(GRAB_DELAY_MS);
    const files = readClipboardFiles();
    restoreClipboard(snap);
    return files[0] || null;
  } catch {
    return null;
  } finally {
    grabbing = false;
  }
}

function createHotkeyManager({ onFile }) {
  let registered = null;

  return {
    /** (Re)register the combo. Returns { ok, error } for the settings UI. */
    register(combo) {
      this.unregister();
      if (!combo) return { ok: false, error: "empty" };
      if (process.platform !== "win32") {
        // Still register so dev on Linux/macOS works for in-app flows.
      }
      try {
        const ok = globalShortcut.register(combo, () => {
          grabSelectedFile().then((p) => { if (p) onFile(p); });
        });
        if (!ok) return { ok: false, error: "busy" };
        registered = combo;
        return { ok: true };
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    },
    unregister() {
      if (registered) {
        try { globalShortcut.unregister(registered); } catch { /* ignore */ }
        registered = null;
      }
    },
    current: () => registered,
    grabSelectedFile,
  };
}

module.exports = { createHotkeyManager, grabSelectedFile };
