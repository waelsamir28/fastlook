"use strict";

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, globalShortcut, protocol, Notification, nativeImage, clipboard } = require("electron");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const archives = require("./archives.cjs");
const office = require("./office.cjs");
const settings = require("./settings.cjs");
const logger = require("./logger.cjs");
const spaceHook = require("./space-hook.cjs");

// Allow the renderer to load local files through a privileged custom scheme.
protocol.registerSchemesAsPrivileged([
  { scheme: "fastlock", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

app.setAppUserModelId("com.alg.fastlock");

/** @type {Electron.BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;
/** @type {string | null} */
let pendingOpenPath = null;
/** @type {string[]} */
let recents = [];
/** @type {Electron.BrowserWindow | null} */
let floatingWindow = null;
let isQuitting = false;

const RECENTS_FILE = path.join(app.getPath("userData"), "recents.json");
const ICON = path.join(__dirname, "icon.ico");

function userData() {
  return app.getPath("userData");
}
function userSettings() {
  return settings.load(userData());
}

function loadRecents() {
  try {
    recents = JSON.parse(fs.readFileSync(RECENTS_FILE, "utf-8"));
    if (!Array.isArray(recents)) recents = [];
  } catch {
    recents = [];
  }
}
function saveRecents() {
  try {
    fs.writeFileSync(RECENTS_FILE, JSON.stringify(recents.slice(0, 20)));
  } catch {
    /* ignore */
  }
}

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}

function extOf(name) {
  const m = /\.([^.\\/]+)$/.exec(name);
  return m ? m[1].toUpperCase() : "";
}

// ----------------------------------------------------------------------------
// Custom protocol: serves a real local file by path, with the right MIME type.
// Used by <img>, <video>, <audio> and the PDF viewer in the renderer.
// ----------------------------------------------------------------------------
const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml",
  avif: "image/avif", tif: "image/tiff", tiff: "image/tiff",
  pdf: "application/pdf",
  mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", avi: "video/x-msvideo",
  mov: "video/quicktime", wmv: "video/x-ms-wmv", m4v: "video/mp4",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
  m4a: "audio/mp4", aac: "audio/aac", wma: "audio/x-ms-wma",
  txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", md: "text/markdown; charset=utf-8",
  json: "application/json; charset=utf-8", log: "text/plain; charset=utf-8",
  xml: "text/xml; charset=utf-8", html: "text/html; charset=utf-8", css: "text/css; charset=utf-8",
  js: "text/plain; charset=utf-8", ts: "text/plain; charset=utf-8", yml: "text/plain; charset=utf-8",
  ini: "text/plain; charset=utf-8", sql: "text/plain; charset=utf-8",
};
function mimeFor(ext) {
  return MIME[ext.toLowerCase()] || "application/octet-stream";
}

function handleFastlock(request, callback) {
  try {
    const url = new URL(request.url);
    const p = decodeURIComponent(url.searchParams.get("path") || "");
    if (!p || !path.isAbsolute(p) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
      callback({ statusCode: 404, data: "Not found", mimeType: "text/plain" });
      return;
    }
    const ext = extOf(p);
    const mt = mimeFor(ext);
    const buf = fs.readFileSync(p);
    callback({
      statusCode: 200,
      data: buf,
      mimeType: mt,
      charset: mt.startsWith("text/") || mt === "application/json" ? "utf-8" : undefined,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  } catch (e) {
    callback({ statusCode: 500, data: "Error", mimeType: "text/plain" });
  }
}

// ----------------------------------------------------------------------------
// Window
// ----------------------------------------------------------------------------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    center: true,
    show: false,
    backgroundColor: "#0b1220",
    autoHideMenuBar: true,
    title: "ALG-FASTLOCK",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });

  mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));

  mainWindow.once("ready-to-show", () => {
    if (mainWindow) mainWindow.show();
    if (pendingOpenPath) {
      mainWindow.webContents.send("open-path", pendingOpenPath);
      pendingOpenPath = null;
    }
  });

  // Close behavior (setting): tray (default) / hide / quit — keeps the app
  // resident so the Space quick-preview works even when "closed".
  mainWindow.on("close", (e) => {
    if (isQuitting) return;
    const behavior = userSettings().closeBehavior || "tray";
    if (behavior === "quit") return;
    e.preventDefault();
    mainWindow.hide();
    try {
      if (behavior === "tray" && tray) tray.setVisible(true);
      if (behavior === "hide" && tray) tray.setVisible(false);
    } catch { /* ignore */ }
    logger.log("info", `window hidden (closeBehavior=${behavior})`);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ----------------------------------------------------------------------------
// Floating preview window — a separate frameless, always-on-top window
// (theme templates, pin, opacity, remembered geometry). Loads the same bundle
// with #float, which renders the dedicated FloatingApp root.
// ----------------------------------------------------------------------------
function saveFloatGeom() {
  if (!floatingWindow || floatingWindow.isDestroyed()) return;
  try {
    const b = floatingWindow.getBounds();
    settings.set(userData(), { floatPos: { x: b.x, y: b.y, w: b.width, h: b.height } });
  } catch { /* ignore */ }
}

function createFloatingWindow() {
  if (floatingWindow && !floatingWindow.isDestroyed()) return floatingWindow;
  const s = userSettings();
  floatingWindow = new BrowserWindow({
    width: (s.floatPos && s.floatPos.w) || 460,
    height: (s.floatPos && s.floatPos.h) || 560,
    minWidth: 320,
    minHeight: 260,
    show: false,
    frame: false,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop: !!s.floatPin,
    backgroundColor: "#101018",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  try {
    floatingWindow.setAlwaysOnTop(!!s.floatPin, "screen-saver");
    if (s.floatPos && Number.isFinite(s.floatPos.x)) {
      floatingWindow.setBounds({ x: s.floatPos.x, y: s.floatPos.y, width: s.floatPos.w, height: s.floatPos.h });
    } else {
      floatingWindow.center();
    }
    floatingWindow.setOpacity(Math.min(1, Math.max(0.4, Number(s.floatOpacity) || 0.97)));
  } catch { /* ignore */ }
  floatingWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"), { hash: "float" });
  floatingWindow.once("ready-to-show", () => {
    if (floatingWindow && !floatingWindow.isDestroyed()) floatingWindow.show();
  });
  floatingWindow.on("moved", saveFloatGeom);
  floatingWindow.on("resized", saveFloatGeom);
  floatingWindow.on("closed", () => {
    floatingWindow = null;
  });
  logger.log("info", "floating window created");
  return floatingWindow;
}

function siblingsOf(p) {
  try {
    const dir = path.dirname(p);
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
}

function showFloating(p) {
  if (!p) return false;
  try {
    const win = createFloatingWindow();
    const payload = { path: p, siblings: siblingsOf(p) };
    const send = () => {
      if (!win || win.isDestroyed()) return;
      win.webContents.send("float-open", payload);
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    };
    if (win.webContents.isLoading()) win.webContents.once("did-finish-load", send);
    else send();
    return true;
  } catch (err) {
    logger.log("error", "showFloating: " + err.message);
    return false;
  }
}

function broadcastSettings(next) {
  try {
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.webContents.send("settings-changed", next);
    }
  } catch { /* ignore */ }
}

// ----------------------------------------------------------------------------
// System tray — a real Windows notification-area icon.
// ----------------------------------------------------------------------------
function buildTrayMenu() {
  const recentItems = recents.slice(0, 8).map((p) => ({
    label: path.basename(p),
    click: () => openExternalPath(p),
  }));
  const template = [
    { label: "فتح ملف...", click: () => openFileDialog() },
    { label: "فتح مجلد...", click: () => openFolderDialog() },
  ];
  if (recentItems.length) {
    template.push({ type: "separator" });
    template.push({ label: "الملفات الأخيرة", submenu: recentItems });
  }
  template.push({ type: "separator" });
  template.push({
    label: "إظهار / إخفاء النافذة",
    click: () => toggleWindow(),
  });
  template.push({ label: "فحص التحديثات...", click: () => runUpdateCheck() });
  template.push({
    label: "الإعدادات",
    click: () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send("open-settings");
      }
    },
  });
  template.push({ type: "separator" });
  template.push({
    label: "خروج",
    click: () => {
      isQuitting = true;
      try { if (floatingWindow && !floatingWindow.isDestroyed()) floatingWindow.destroy(); } catch { /* ignore */ }
      app.quit();
    },
  });
  return Menu.buildFromTemplate(template);
}

function setupTray() {
  if (tray) return;
  try {
    tray = new Tray(ICON);
  } catch {
    return;
  }
  tray.setToolTip("ALG-FASTLOCK — معاينة فورية للملفات");
  tray.setContextMenu(buildTrayMenu());
  tray.on("click", () => toggleWindow());
}

function refreshTray() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

function toggleWindow() {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) mainWindow.hide();
  else {
    mainWindow.show();
    mainWindow.focus();
  }
}

// ----------------------------------------------------------------------------
// Opening real files (dialogs, command-line, associations, second instance)
// ----------------------------------------------------------------------------
function openFileDialog() {
  if (!mainWindow) return;
  dialog
    .showOpenDialog(mainWindow, { properties: ["openFile", "multiSelections"] })
    .then((r) => {
      if (!r.canceled && r.filePaths.length) openExternalPath(r.filePaths[0]);
    });
}
function openFolderDialog() {
  if (!mainWindow) return;
  dialog
    .showOpenDialog(mainWindow, { properties: ["openDirectory"] })
    .then((r) => {
      if (!r.canceled && r.filePaths.length) openExternalPath(r.filePaths[0]);
    });
}

function openExternalPath(p) {
  if (!p) return;
  addRecent(p);
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send("open-path", p);
  } else {
    pendingOpenPath = p;
  }
}

function parseArgvFile(argv) {
  // Skip the executable path and Electron/Chromium flags.
  const candidates = argv.slice(1).filter((a) => !a.startsWith("-") && !a.startsWith("--"));
  for (const a of candidates) {
    try {
      if (fs.existsSync(a) && (fs.statSync(a).isFile() || fs.statSync(a).isDirectory())) return a;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function addRecent(p) {
  recents = [p, ...recents.filter((x) => x !== p)].slice(0, 20);
  saveRecents();
  refreshTray();
  try {
    app.addRecentDocument(p);
  } catch {
    /* ignore */
  }
}

// ----------------------------------------------------------------------------
// IPC handlers
// ----------------------------------------------------------------------------
ipcMain.handle("dialog:openFile", () => {
  const r = dialog.showOpenDialogSync({ properties: ["openFile", "multiSelections"] });
  return r && r.length ? r[0] : null;
});
ipcMain.handle("dialog:openDirectory", () => {
  const r = dialog.showOpenDialogSync({ properties: ["openDirectory"] });
  return r && r.length ? r[0] : null;
});

ipcMain.handle("fs:stat", (_e, p) => {
  const st = fs.statSync(p);
  return {
    path: p,
    name: path.basename(p),
    ext: extOf(p),
    isDir: st.isDirectory(),
    sizeBytes: st.size,
    modified: st.mtime.toISOString(),
  };
});

ipcMain.handle("fs:readText", (_e, p) => {
  const buf = fs.readFileSync(p);
  const MAX = 5 * 1024 * 1024;
  let s = buf.subarray(0, MAX).toString("utf-8");
  if (buf.length > MAX) s += `\n\n… (تم اقتطاع الملف — الحجم الكلي ${formatBytes(buf.length)})`;
  return s;
});

ipcMain.handle("fs:readDir", (_e, p) => {
  const entries = fs.readdirSync(p, { withFileTypes: true });
  const out = entries
    .map((e) => {
      const cp = path.join(p, e.name);
      let st;
      try {
        st = fs.statSync(cp);
      } catch {
        st = { size: 0, isDirectory: () => false, mtime: new Date(0) };
      }
      return {
        path: cp,
        name: e.name,
        ext: extOf(e.name),
        isDir: e.isDirectory(),
        sizeBytes: st.size,
        modified: st.mtime.toISOString(),
      };
    })
    .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, "ar") : a.isDir ? -1 : 1));
  return out;
});

// ---------------------------------------------------------------------------
// Archive engine (ZIP / 7z / RAR / TAR / GZ / BZ2 / XZ / CAB / ISO / ZST ...)
// — see electron/archives.cjs (libarchive WASM + fzstd, fully offline).
// ---------------------------------------------------------------------------
ipcMain.handle("fs:archiveEntries", (_e, p) => archives.listArchiveEntries(p));

ipcMain.handle("fs:extractArchiveEntry", (_e, p, entry) => archives.extractArchiveEntry(p, entry));

ipcMain.handle("fs:extractArchiveEntries", async (_e, p, names) => {
  const opts = { properties: ["openDirectory", "createDirectory"], title: "اختر مجلد الاستخراج" };
  const r = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  const res = await archives.extractArchiveEntries(p, names, r.filePaths[0]);
  return { ...res, dest: r.filePaths[0] };
});

ipcMain.handle("fs:checkArchiveIntegrity", (_e, p) => archives.checkArchiveIntegrity(p));

ipcMain.handle("fs:saveText", async (_e, defaultName, content) => {
  const opts = {
    defaultPath: defaultName,
    filters: [{ name: "قائمة", extensions: ["csv", "txt"] }],
  };
  const r = mainWindow ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, content, "utf-8");
  return r.filePath;
});

// ---------------------------------------------------------------------------
// Office preview (DOCX via mammoth, XLSX via SheetJS, PPTX via OOXML text).
// ---------------------------------------------------------------------------
ipcMain.handle("office:parse", (_e, p) => office.parseOffice(p));

// ---------------------------------------------------------------------------
// Native Windows toast notification.
// ---------------------------------------------------------------------------
ipcMain.handle("app:notify", (_e, title, body) => {
  try {
    if (Notification.isSupported()) new Notification({ title: String(title), body: String(body), icon: ICON }).show();
  } catch {
    /* ignore */
  }
  return true;
});

// ---------------------------------------------------------------------------
// Windows Explorer context menu ("معاينة بـ ALG-FASTLOCK") — per-user HKCU
// registry keys, no admin rights required.
// ---------------------------------------------------------------------------
const CONTEXT_KEYS = [
  "HKCU\\Software\\Classes\\*\\shell\\ALG-FASTLOCK",
  "HKCU\\Software\\Classes\\Directory\\shell\\ALG-FASTLOCK",
];
function regExec(args) {
  return new Promise((resolve) => {
    try {
      execFile("reg", args, { windowsHide: true }, (err) => resolve(!err));
    } catch {
      resolve(false);
    }
  });
}
function contextCommand() {
  const exe = app.isPackaged
    ? `"${process.execPath}"`
    : `"${process.execPath}" "${app.getAppPath()}"`;
  return `${exe} "%1"`;
}
ipcMain.handle("context:set", async (_e, enable) => {
  if (process.platform !== "win32") return { ok: false, error: "هذه الميزة خاصة بنظام ويندوز" };
  const cmd = contextCommand();
  let ok = true;
  if (enable) {
    for (const key of CONTEXT_KEYS) {
      ok = (await regExec(["add", key, "/ve", "/d", "معاينة بـ ALG-FASTLOCK", "/f"])) && ok;
      ok = (await regExec(["add", key, "/v", "Icon", "/d", process.execPath, "/f"])) && ok;
      ok = (await regExec(["add", `${key}\\command`, "/ve", "/d", cmd, "/f"])) && ok;
    }
  } else {
    for (const key of CONTEXT_KEYS) ok = (await regExec(["delete", key, "/f"])) && ok;
  }
  return { ok, enabled: !!enable };
});
ipcMain.handle("context:status", () => {
  if (process.platform !== "win32") return Promise.resolve(false);
  return regExec(["query", CONTEXT_KEYS[0]]);
});

// Open Windows "Default apps" settings (the safe way to restore defaults —
// Windows protects the UserChoice registry hash, so Settings is the only
// legitimate reset path).
ipcMain.handle("shell:defaultApps", async () => {
  try {
    await shell.openExternal("ms-settings:defaultapps");
    return true;
  } catch {
    return false;
  }
});

// ---------------------------------------------------------------------------
// Optional update check — MANUAL only (never runs on its own, offline-safe).
// ---------------------------------------------------------------------------
let updater = null;
function getUpdater() {
  if (!updater) {
    try {
      updater = require("electron-updater").autoUpdater;
      updater.autoDownload = false;
      updater.autoInstallOnAppQuit = false;
      updater.on("error", () => {});
    } catch {
      return null;
    }
  }
  return updater;
}
function verGt(a, b) {
  const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}
async function runUpdateCheck() {
  if (!app.isPackaged) return { status: "dev" };
  const u = getUpdater();
  if (!u) return { status: "error", message: "updater unavailable" };
  try {
    const res = await u.checkForUpdates();
    const info = res && res.updateInfo;
    if (!info || !verGt(info.version, app.getVersion())) {
      return { status: "latest", version: app.getVersion() };
    }
    const ask = await dialog.showMessageBox({
      type: "question",
      buttons: ["تنزيل التحديث", "لاحقاً"],
      defaultId: 0,
      cancelId: 1,
      title: "تحديث جديد",
      message: `يوجد إصدار جديد: ${info.version}`,
      detail: `الإصدار الحالي: ${app.getVersion()}\nسيتم التنزيل الآن، ويمكنك إعادة التشغيل لاحقاً لتطبيقه.`,
    });
    if (ask.response !== 0) return { status: "later", version: info.version };
    u.autoDownload = true;
    await u.downloadUpdate();
    const done = await dialog.showMessageBox({
      type: "question",
      buttons: ["إعادة التشغيل الآن", "لاحقاً"],
      defaultId: 0,
      cancelId: 1,
      title: "التحديث جاهز",
      message: `تم تنزيل الإصدار ${info.version}.`,
      detail: "هل تريد إعادة التشغيل الآن لتطبيق التحديث؟",
    });
    if (done.response === 0) {
      u.quitAndInstall();
      return { status: "installing", version: info.version };
    }
    return { status: "downloaded", version: info.version };
  } catch (e) {
    return { status: "error", message: String((e && e.message) || e) };
  }
}
ipcMain.handle("updates:check", () => runUpdateCheck());

// ---------------------------------------------------------------------------
// Floating preview window
// ---------------------------------------------------------------------------
ipcMain.handle("float:show", (_e, p) => showFloating(p));
ipcMain.handle("float:close", () => {
  if (floatingWindow && !floatingWindow.isDestroyed()) floatingWindow.close();
  return true;
});
ipcMain.handle("float:pin", (_e, on) => {
  settings.set(userData(), { floatPin: !!on });
  if (floatingWindow && !floatingWindow.isDestroyed()) {
    try { floatingWindow.setAlwaysOnTop(!!on, "screen-saver"); } catch { /* ignore */ }
  }
  return !!on;
});
ipcMain.handle("float:opacity", (_e, v) => {
  const val = Math.min(1, Math.max(0.4, Number(v) || 0.97));
  settings.set(userData(), { floatOpacity: val });
  if (floatingWindow && !floatingWindow.isDestroyed()) {
    try { floatingWindow.setOpacity(val); } catch { /* ignore */ }
  }
  return val;
});
ipcMain.handle("float:navigate", (_e, currentPath, dir) => {
  const sibs = siblingsOf(currentPath);
  const idx = sibs.indexOf(currentPath);
  const next = sibs[idx + (dir === "prev" ? -1 : 1)];
  if (!next) return null;
  const payload = { path: next, siblings: sibs };
  try {
    if (floatingWindow && !floatingWindow.isDestroyed()) {
      floatingWindow.webContents.send("float-open", payload);
    }
  } catch { /* ignore */ }
  return payload;
});

// ---------------------------------------------------------------------------
// Settings store (theme / accent / language / behavior / integrations)
// ---------------------------------------------------------------------------
function applySideEffects(next, patch) {
  if (!patch) return;
  if ("spacePreview" in patch) spaceHook.setEnabled(!!next.spacePreview);
  if ("startup" in patch) setStartup(!!next.startup);
  if ("floatPin" in patch && floatingWindow && !floatingWindow.isDestroyed()) {
    try { floatingWindow.setAlwaysOnTop(!!next.floatPin, "screen-saver"); } catch { /* ignore */ }
  }
  if ("floatOpacity" in patch && floatingWindow && !floatingWindow.isDestroyed()) {
    try { floatingWindow.setOpacity(Math.min(1, Math.max(0.4, Number(next.floatOpacity) || 0.97))); } catch { /* ignore */ }
  }
}

ipcMain.handle("settings:get", () => userSettings());
ipcMain.handle("settings:set", (_e, patch) => {
  const next = settings.set(userData(), patch || {});
  applySideEffects(next, patch);
  broadcastSettings(next);
  logger.log("info", "settings updated: " + Object.keys(patch || {}).join(","));
  return next;
});
ipcMain.handle("settings:export", async () => {
  try {
    const opts = { defaultPath: "fastlock-settings.json", filters: [{ name: "JSON", extensions: ["json"] }] };
    const r = mainWindow ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, settings.exportTo(userData()), "utf-8");
    return r.filePath;
  } catch {
    return null;
  }
});
ipcMain.handle("settings:import", async () => {
  try {
    const opts = { properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }] };
    const r = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths.length) return null;
    const next = settings.importFrom(userData(), fs.readFileSync(r.filePaths[0], "utf-8"));
    applySideEffects(next, next);
    broadcastSettings(next);
    return next;
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
});
ipcMain.handle("settings:reset", () => {
  const next = settings.reset(userData());
  applySideEffects(next, { spacePreview: true, startup: true, floatPin: true, floatOpacity: true });
  broadcastSettings(next);
  return next;
});

// Windows "run at startup" (HKCU Run key — no admin required).
async function setStartup(enable) {
  if (process.platform !== "win32") return false;
  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
  const exe = app.isPackaged
    ? `"${process.execPath}"`
    : `"${process.execPath}" "${app.getAppPath()}"`;
  if (enable) return regExec(["add", key, "/v", "ALG-FASTLOCK", "/t", "REG_SZ", "/d", exe, "/f"]);
  return regExec(["delete", key, "/v", "ALG-FASTLOCK", "/f"]);
}
ipcMain.handle("startup:set", (_e, enable) => setStartup(!!enable));

// ---------------------------------------------------------------------------
// Thumbnails (item: cached image previews for the folder grid)
// ---------------------------------------------------------------------------
ipcMain.handle("fs:thumb", async (_e, p) => {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return null;
    const cacheDir = path.join(userData(), "thumbs");
    fs.mkdirSync(cacheDir, { recursive: true });
    const key = crypto.createHash("sha1").update(`${p}|${st.mtimeMs}|${st.size}`).digest("hex");
    const cacheFile = path.join(cacheDir, key + ".png");
    if (fs.existsSync(cacheFile)) {
      return "data:image/png;base64," + fs.readFileSync(cacheFile).toString("base64");
    }
    const img = await nativeImage.createThumbnailFromPath(p, { width: 320, height: 320 });
    if (!img || img.isEmpty()) return null;
    const buf = img.toPNG();
    fs.writeFileSync(cacheFile, buf);
    return "data:image/png;base64," + buf.toString("base64");
  } catch {
    return null;
  }
});

// Copy the current preview as a PNG to the clipboard (item: نسخ المعاينة كصورة)
ipcMain.handle("app:capture", async (_e, which) => {
  try {
    const win = which === "float" && floatingWindow && !floatingWindow.isDestroyed()
      ? floatingWindow
      : mainWindow;
    if (!win) return false;
    const img = await win.webContents.capturePage();
    clipboard.writeImage(img);
    return true;
  } catch {
    return false;
  }
});

// Privacy: wipe the recents list
ipcMain.handle("recent:clear", () => {
  recents = [];
  saveRecents();
  refreshTray();
  try { app.clearRecentDocuments(); } catch { /* ignore */ }
  return true;
});

// Log viewer (Settings -> diagnostics)
ipcMain.handle("log:tail", (_e, n) => logger.tail(Number(n) || 120));

ipcMain.handle("shell:open", (_e, p) => shell.openPath(p));
ipcMain.handle("shell:showItem", (_e, p) => shell.showItemInFolder(p));

ipcMain.handle("fs:specialDirs", () => {
  const map = {
    desktop: "سطح المكتب",
    documents: "المستندات",
    downloads: "التنزيلات",
    pictures: "الصور",
    music: "الموسيقى",
    videos: "الفيديو",
    home: "مجلد المستخدم",
  };
  const out = [];
  for (const [id, name] of Object.entries(map)) {
    try {
      out.push({ name, path: app.getPath(id) });
    } catch {
      /* ignore */
    }
  }
  // "This PC" — root of the system drive.
  try {
    out.unshift({ name: "هذا الكمبيوتر", path: process.env.SystemDrive || "C:\\" });
  } catch {
    /* ignore */
  }
  return out;
});

ipcMain.handle("recent:add", (_e, p) => {
  addRecent(p);
  return true;
});
ipcMain.handle("recent:list", () => recents.slice());

// ----------------------------------------------------------------------------
// Lifecycle
// ----------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const p = parseArgvFile(argv);
    if (p) openExternalPath(p);
    else if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.registerBufferProtocol("fastlock", handleFastlock);
    logger.init(userData());
    logger.log("info", `ALG-FASTLOCK v${app.getVersion()} starting`);
    loadRecents();
    createWindow();
    setupTray();

    // Global Space-bar quick preview (works even while the window is hidden).
    try {
      const s = userSettings();
      spaceHook.start({
        enable: s.spacePreview && process.platform === "win32",
        callback: (p) => showFloating(p),
        logger: (lvl, msg) => logger.log(lvl === "warn" ? "warn" : lvl === "error" ? "error" : "info", msg),
      });
      if (s.startup) setStartup(true);
    } catch (err) {
      logger.log("warn", "space hook init: " + err.message);
    }

    try {
      globalShortcut.register("CommandOrControl+Alt+Space", toggleWindow);
    } catch {
      /* shortcut already taken — ignore */
    }

    // File passed on the command line at launch (e.g. via "Open with").
    const p = parseArgvFile(process.argv);
    if (p) pendingOpenPath = p;

    // macOS open-file event (for completeness).
    app.on("open-file", (e, filePath) => {
      e.preventDefault();
      openExternalPath(filePath);
    });

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    try { spaceHook.stop(); } catch { /* ignore */ }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
