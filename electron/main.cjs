"use strict";

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, globalShortcut, protocol, Notification, clipboard, nativeImage } = require("electron");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { pathToFileURL } = require("node:url");
const files = require("./files.cjs");
const archives = require("./archives.cjs");
const office = require("./office.cjs");
const { createSettingsStore } = require("./settings.cjs");
const { createPreviewController } = require("./previewWin.cjs");
const { createHotkeyManager } = require("./hotkey.cjs");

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
let rendererReady = false;
/** @type {string[]} */
let recents = [];
let appQuitting = false;
let trayHintShown = false;
/** @type {ReturnType<typeof createPreviewController> | null} */
let preview = null;
let lastHotkey = null;
let lastLogin = null;

const RECENTS_FILE = path.join(app.getPath("userData"), "recents.json");
const ICON = path.join(__dirname, "icon.ico");
const INDEX = path.join(__dirname, "..", "dist", "index.html");
const INDEX_URL = pathToFileURL(INDEX).href;
const PRELOAD = path.join(__dirname, "preload.cjs");

// Shared settings (theme / language / behavior / floating window / hotkey).
const settings = createSettingsStore(app.getPath("userData"));

// In-memory error log surfaced in Settings → Privacy / About (item 20).
const errorLog = [];
function logError(source, message, stack) {
  errorLog.push({
    t: new Date().toISOString(),
    source: String(source || "?").slice(0, 40),
    message: String(message || "").slice(0, 500),
    stack: String(stack || "").slice(0, 1500),
  });
  if (errorLog.length > 200) errorLog.shift();
}
process.on("uncaughtException", (e) => logError("main", e && e.message, e && e.stack));
process.on("unhandledRejection", (e) => logError("main-rejection", e && e.message || String(e), e && e.stack));

const hotkey = createHotkeyManager({ onFile: (p) => preview && preview.show(p) });

function broadcast(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload);
  }
}

function applyStartAtLogin(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: !!enabled,
      path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      args: [],
      name: "ALG-FASTLOCK",
    });
  } catch (e) {
    logError("startup", e && e.message);
  }
}

// Keep every window + Windows integration in sync with settings changes.
settings.onChange((s) => {
  broadcast("settings:changed", s);
  if (preview) preview.applyChrome();
  if (s.startAtLogin !== lastLogin) {
    lastLogin = s.startAtLogin;
    applyStartAtLogin(s.startAtLogin);
  }
  if (s.globalHotkey !== lastHotkey) {
    lastHotkey = s.globalHotkey;
    const r = hotkey.register(s.globalHotkey);
    if (!r.ok) logError("hotkey", `register "${s.globalHotkey}" failed: ${r.error}`);
  }
});

function loadRecents() {
  try {
    recents = JSON.parse(fs.readFileSync(RECENTS_FILE, "utf-8"));
    recents = Array.isArray(recents) ? recents.filter((p) => typeof p === "string" && p).slice(0, 20) : [];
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

// ----------------------------------------------------------------------------
// Window
// ----------------------------------------------------------------------------
function createWindow() {
  rendererReady = false;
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
      sandbox: true,
      preload: PRELOAD,
    },
  });

  // The privileged bridge must never follow a link in a preview to another page.
  const contents = mainWindow.webContents;
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("did-start-navigation", (event) => {
    if (event.isMainFrame && !event.isSameDocument) rendererReady = false;
  });
  mainWindow.loadFile(INDEX);
  mainWindow.once("ready-to-show", () => mainWindow?.show());

  // Close-button behavior (item 12): tray / hide / real quit.
  mainWindow.on("close", (e) => {
    if (appQuitting) return;
    const behavior = settings.get().closeBehavior;
    if (behavior === "quit") return;
    e.preventDefault();
    mainWindow.hide();
    if (behavior === "tray" && !trayHintShown) {
      trayHintShown = true;
      try {
        if (Notification.isSupported()) {
          new Notification({
            title: "ALG-FASTLOCK",
            body: "البرنامج يستمر في الخلفية — المعاينة العائمة تفضل شغالة",
            icon: ICON,
          }).show();
        }
      } catch { /* ignore */ }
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
    .showOpenDialog(mainWindow, { properties: ["openFile"] })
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
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  if (mainWindow && rendererReady) {
    mainWindow.webContents.send("open-path", p);
  } else {
    pendingOpenPath = p;
  }
}

function parseArgvFile(argv, cwd = process.cwd()) {
  // In development argv[1] is the application itself (usually ".").
  for (const a of argv.slice(process.defaultApp ? 2 : 1)) {
    if (!a || a.startsWith("-")) continue;
    try {
      const p = path.resolve(cwd, a);
      const st = fs.statSync(p);
      if (st.isFile() || st.isDirectory()) return p;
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
function isMainFrame(event) {
  return mainWindow && event.sender === mainWindow.webContents &&
    event.senderFrame === mainWindow.webContents.mainFrame && event.senderFrame.url === INDEX_URL;
}

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isMainFrame(event)) throw new Error("Invalid IPC sender");
    return fn(event, ...args);
  });
}

// ready-to-show can precede the React subscription, especially on cold starts.
ipcMain.on("open-path:ready", (event) => {
  if (!isMainFrame(event)) return;
  rendererReady = true;
  if (pendingOpenPath) {
    event.sender.send("open-path", pendingOpenPath);
    pendingOpenPath = null;
  }
});

handle("dialog:openFile", async () => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ["openFile"] });
  return r.filePaths[0] || null;
});
handle("dialog:openDirectory", async () => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"] });
  return r.filePaths[0] || null;
});

handle("fs:stat", (_e, p) => files.stat(p));
handle("fs:readText", (_e, p) => files.readText(p));
handle("fs:readDir", (_e, p) => files.readDir(p));

// ---------------------------------------------------------------------------
// Archive engine (ZIP / 7z / RAR / TAR / GZ / BZ2 / XZ / CAB / ISO / ZST ...)
// — see electron/archives.cjs (libarchive WASM + Node's built-in zstd, fully offline).
// ---------------------------------------------------------------------------
handle("fs:archiveEntries", (_e, p) => archives.listArchiveEntries(p));

handle("fs:extractArchiveEntry", (_e, p, entry) => archives.extractArchiveEntry(p, entry));

handle("fs:extractArchiveEntries", async (_e, p, names) => {
  const opts = { properties: ["openDirectory", "createDirectory"], title: "اختر مجلد الاستخراج" };
  const r = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  const res = await archives.extractArchiveEntries(p, names, r.filePaths[0]);
  return { ...res, dest: r.filePaths[0] };
});

handle("fs:checkArchiveIntegrity", (_e, p) => archives.checkArchiveIntegrity(p));

handle("fs:saveText", async (_e, defaultName, content) => {
  const opts = {
    defaultPath: defaultName,
    filters: [{ name: "قائمة", extensions: ["csv", "txt"] }],
  };
  const r = mainWindow ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, content, "utf-8");
  return r.filePath;
});

// ---------------------------------------------------------------------------
// Office preview (DOCX via mammoth, XLSX via read-excel-file, PPTX via OOXML text).
// ---------------------------------------------------------------------------
handle("office:parse", (_e, p) => office.parseOffice(p));

// ---------------------------------------------------------------------------
// Native Windows toast notification.
// ---------------------------------------------------------------------------
handle("app:notify", (_e, title, body) => {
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
// Portable launches run from a disposable unpack directory, not the original EXE.
const launcher = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
function contextCommand() {
  const exe = app.isPackaged
    ? `"${launcher}"`
    : `"${process.execPath}" "${app.getAppPath()}"`;
  return `${exe} "%1"`;
}
handle("context:set", async (_e, enable) => {
  if (process.platform !== "win32") return { ok: false, error: "هذه الميزة خاصة بنظام ويندوز" };
  const cmd = contextCommand();
  let ok = true;
  if (enable) {
    for (const key of CONTEXT_KEYS) {
      ok = (await regExec(["add", key, "/ve", "/d", "معاينة بـ ALG-FASTLOCK", "/f"])) && ok;
      ok = (await regExec(["add", key, "/v", "Icon", "/d", launcher, "/f"])) && ok;
      ok = (await regExec(["add", `${key}\\command`, "/ve", "/d", cmd, "/f"])) && ok;
    }
  } else {
    for (const key of CONTEXT_KEYS) ok = (await regExec(["delete", key, "/f"])) && ok;
  }
  return { ok, enabled: !!enable };
});
handle("context:status", () => {
  if (process.platform !== "win32") return Promise.resolve(false);
  return regExec(["query", CONTEXT_KEYS[0]]);
});

// Open Windows "Default apps" settings (the safe way to restore defaults —
// Windows protects the UserChoice registry hash, so Settings is the only
// legitimate reset path).
handle("shell:defaultApps", async () => {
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
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    // NSIS updates install the application, which a portable user did not request.
    await shell.openExternal("https://github.com/waelsamir28/fastlook/releases/latest");
    return { status: "portable" };
  }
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
handle("updates:check", () => runUpdateCheck());

handle("shell:open", (_e, p) => shell.openPath(p));
handle("shell:showItem", (_e, p) => shell.showItemInFolder(p));

handle("fs:specialDirs", () => {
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
  const root = process.platform === "win32" ? path.win32.parse(`${process.env.SystemDrive || "C:"}\\`).root : "/";
  out.unshift({ name: "هذا الكمبيوتر", path: root });
  return out;
});

handle("recent:add", (_e, p) => {
  addRecent(p);
  return true;
});
handle("recent:list", () => recents.slice());

// ---------------------------------------------------------------------------
// Settings / privacy / error log / floating preview (v1.3.0)
// ---------------------------------------------------------------------------
handle("settings:get", () => ({
  settings: settings.get(),
  hotkey: hotkey.current(),
  version: app.getVersion(),
  startAtLoginActual: (() => {
    try { return !!app.getLoginItemSettings().openAtLogin; } catch { return false; }
  })(),
}));

handle("settings:set", (_e, patch) => {
  settings.set(patch);
  return { settings: settings.get(), hotkey: hotkey.current() };
});

handle("settings:reset", () => settings.reset());

handle("settings:export", async () => {
  const opts = {
    defaultPath: "fastlock-settings.json",
    filters: [{ name: "JSON", extensions: ["json"] }],
  };
  const r = mainWindow ? await dialog.showSaveDialog(mainWindow, opts) : await dialog.showSaveDialog(opts);
  if (r.canceled || !r.filePath) return null;
  const payload = {
    app: "alg-fastlock-settings",
    version: app.getVersion(),
    exportedAt: new Date().toISOString(),
    settings: settings.get(),
  };
  await fs.promises.writeFile(r.filePath, JSON.stringify(payload, null, 2), "utf-8");
  return r.filePath;
});

handle("settings:import", async () => {
  const r = mainWindow
    ? await dialog.showOpenDialog(mainWindow, { filters: [{ name: "JSON", extensions: ["json"] }], properties: ["openFile"] })
    : await dialog.showOpenDialog({ filters: [{ name: "JSON", extensions: ["json"] }], properties: ["openFile"] });
  if (r.canceled || !r.filePaths.length) return { canceled: true };
  try {
    const parsed = JSON.parse(await fs.promises.readFile(r.filePaths[0], "utf-8"));
    const next = parsed && typeof parsed === "object" ? parsed.settings || parsed : null;
    if (!next || typeof next !== "object") return { error: "ملف إعدادات غير صالح" };
    return { settings: settings.replace(next) };
  } catch (e) {
    return { error: "تعذّرت قراءة الملف: " + String((e && e.message) || e) };
  }
});

handle("privacy:clear", (_e, kinds) => {
  const list = Array.isArray(kinds) ? kinds : [];
  const done = [];
  if (list.includes("recents")) {
    recents = [];
    saveRecents();
    done.push("recents");
  }
  if (list.includes("thumbs")) {
    files.clearThumbDir();
    done.push("thumbs");
  }
  if (list.includes("logs")) {
    errorLog.length = 0;
    done.push("logs");
  }
  if (list.includes("floating")) {
    settings.set({ floating: { bounds: null, sizes: {} } });
    done.push("floating");
  }
  return done;
});

handle("log:add", (_e, entry) => {
  logError(entry && entry.source, entry && entry.message, entry && entry.stack);
  return true;
});

handle("log:get", () => ({
  version: app.getVersion(),
  platform: process.platform,
  arch: process.arch,
  entries: errorLog.slice().reverse(),
}));

handle("hotkey:status", () => ({ registered: hotkey.current(), requested: settings.get().globalHotkey }));

handle("preview:open", (_e, p) => {
  if (typeof p === "string" && p) preview && preview.show(p);
  return true;
});

handle("clipboard:writeText", (_e, text) => {
  try {
    clipboard.writeText(String(text ?? ""));
    return true;
  } catch {
    return false;
  }
});

handle("clipboard:writeImage", (_e, dataUrl) => {
  try {
    const img = nativeImage.createFromDataURL(String(dataUrl || ""));
    if (!img || img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  } catch {
    return false;
  }
});

// External links are limited to the project's GitHub pages.
handle("shell:external", (_e, url) => {
  const u = String(url || "");
  if (/^https:\/\/github\.com\//.test(u)) {
    shell.openExternal(u);
    return true;
  }
  return false;
});

// ----------------------------------------------------------------------------
// Lifecycle
// ----------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv, cwd) => {
    const p = parseArgvFile(argv, cwd);
    if (p) openExternalPath(p);
    else if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle("fastlock", files.handleFastlock);
    files.setThumbDir(path.join(app.getPath("userData"), "thumbs"));
    pendingOpenPath ??= parseArgvFile(process.argv);
    loadRecents();

    preview = createPreviewController({
      settings,
      indexFile: INDEX,
      preloadPath: PRELOAD,
      onOpenInMain: openExternalPath,
    });
    preview.handleIpc(ipcMain);

    createWindow();
    setupTray();

    // Initial Windows integration from persisted settings.
    lastHotkey = settings.get().globalHotkey;
    const hr = hotkey.register(lastHotkey);
    if (!hr.ok) logError("hotkey", `register "${lastHotkey}" failed: ${hr.error}`);
    lastLogin = settings.get().startAtLogin;
    applyStartAtLogin(lastLogin);

    try {
      globalShortcut.register("CommandOrControl+Alt+Space", toggleWindow);
    } catch {
      /* shortcut already taken — ignore */
    }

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
    appQuitting = true;
  });

  app.on("will-quit", () => {
    archives.clearPreviews();
    try { hotkey.unregister(); globalShortcut.unregisterAll(); } catch { /* ignore */ }
    if (preview) preview.destroy();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
