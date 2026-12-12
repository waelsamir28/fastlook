"use strict";

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, globalShortcut, protocol } = require("electron");
const fs = require("fs");
const path = require("path");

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
// Archive listing (ZIP / 7z / RAR v4+v5 / TAR / GZ / BZ2 / XZ / CAB / ISO ...)
// libarchive compiled to WebAssembly — runs offline, no external binaries.
// ---------------------------------------------------------------------------
let archiveLibPromise = null;
function getArchiveLib() {
  if (!archiveLibPromise) {
    archiveLibPromise = (async () => {
      const { pathToFileURL } = require("url");
      // Load the ESM entry from a REAL file: inside the packaged app the
      // package normally lives in app.asar, but worker_threads + WASM must
      // load from the unpacked area (electron-builder asarUnpack keeps it
      // there). In dev the app path is the plain project root.
      let entry = path.join(
        app.getAppPath().replace(/app\.asar([\\/])/, "app.asar.unpacked$1"),
        "node_modules",
        "libarchive.js",
        "dist",
        "libarchive-node.mjs"
      );
      if (!fs.existsSync(entry)) entry = require.resolve("libarchive.js/dist/libarchive-node.mjs");
      const { Archive } = await import(pathToFileURL(entry).href);
      // The library's default worker path is built from URL.pathname, which
      // breaks on Windows drive letters ("/C:/...") and on paths containing
      // spaces (percent-encoded). Re-point it at a real absolute path while
      // reusing the library's own worker-thread client adapter.
      try {
        const { Worker } = require("worker_threads");
        const distDir = path.dirname(entry);
        const opts = Archive._options;
        if (opts && typeof opts.createClient === "function") {
          Archive.init({
            getWorker: () => new Worker(path.join(distDir, "worker-bundle-node.mjs")),
            createClient: opts.createClient,
          });
        }
      } catch {
        /* fall back to the library's default worker resolution */
      }
      return Archive;
    })();
  }
  return archiveLibPromise;
}

ipcMain.handle("fs:archiveEntries", async (_e, p) => {
  try {
    const Archive = await getArchiveLib();
    const buf = await fs.promises.readFile(p);
    const archive = await Archive.open(new File([buf], path.basename(p)));
    try {
      const entries = await archive.getFilesArray();
      return entries.map((e) => ({ name: e.path + e.file.name, size: e.file.size || 0 }));
    } finally {
      await archive.close();
    }
  } catch {
    return []; // corrupt / encrypted / unreadable -> renderer shows fallback
  }
});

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
