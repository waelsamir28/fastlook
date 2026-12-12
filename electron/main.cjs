"use strict";

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, globalShortcut, protocol, Notification } = require("electron");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const archives = require("./archives.cjs");
const office = require("./office.cjs");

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

const RECENTS_FILE = path.join(app.getPath("userData"), "recents.json");
const ICON = path.join(__dirname, "icon.ico");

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

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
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
  template.push({ type: "separator" });
  template.push({ label: "خروج", click: () => app.quit() });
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
    loadRecents();
    createWindow();
    setupTray();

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

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
