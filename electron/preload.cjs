"use strict";

// Secure bridge between the renderer (React) and the Electron main process.
// The renderer only ever calls these high-level methods — it never touches
// Node.js / Electron internals directly.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

const api = {
  // Filesystem / dialogs
  openFile: () => ipcRenderer.invoke("dialog:openFile"),
  openDirectory: () => ipcRenderer.invoke("dialog:openDirectory"),
  stat: (p) => ipcRenderer.invoke("fs:stat", p),
  readText: (p) => ipcRenderer.invoke("fs:readText", p),
  readDir: (p) => ipcRenderer.invoke("fs:readDir", p),
  saveText: (defaultName, content) => ipcRenderer.invoke("fs:saveText", defaultName, content),
  thumb: (p) => ipcRenderer.invoke("fs:thumb", p),
  // Real path of a File object dropped in the renderer (Electron >= 32).
  getPathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch { return (file && file.path) || ""; }
  },

  // Archives
  archiveEntries: (p) => ipcRenderer.invoke("fs:archiveEntries", p),
  extractArchiveEntry: (p, entry) => ipcRenderer.invoke("fs:extractArchiveEntry", p, entry),
  extractArchiveEntries: (p, names) => ipcRenderer.invoke("fs:extractArchiveEntries", p, names),
  checkArchiveIntegrity: (p) => ipcRenderer.invoke("fs:checkArchiveIntegrity", p),

  // Office preview
  parseOffice: (p) => ipcRenderer.invoke("office:parse", p),

  // Shell integration
  openDefault: (p) => ipcRenderer.invoke("shell:open", p),
  showInFolder: (p) => ipcRenderer.invoke("shell:showItem", p),
  openDefaultApps: () => ipcRenderer.invoke("shell:defaultApps"),
  specialDirs: () => ipcRenderer.invoke("fs:specialDirs"),

  // Recents / privacy
  addRecent: (p) => ipcRenderer.invoke("recent:add", p),
  listRecents: () => ipcRenderer.invoke("recent:list"),
  clearRecents: () => ipcRenderer.invoke("recent:clear"),

  // Floating preview window
  showFloating: (p) => ipcRenderer.invoke("float:show", p),
  closeFloating: () => ipcRenderer.invoke("float:close"),
  floatPin: (on) => ipcRenderer.invoke("float:pin", on),
  floatOpacity: (v) => ipcRenderer.invoke("float:opacity", v),
  floatNavigate: (currentPath, dir) => ipcRenderer.invoke("float:navigate", currentPath, dir),
  onFloatOpen: (cb) => {
    ipcRenderer.on("float-open", (_e, payload) => cb(payload));
  },

  // Settings / diagnostics
  settingsGet: () => ipcRenderer.invoke("settings:get"),
  settingsSet: (patch) => ipcRenderer.invoke("settings:set", patch),
  settingsExport: () => ipcRenderer.invoke("settings:export"),
  settingsImport: () => ipcRenderer.invoke("settings:import"),
  settingsReset: () => ipcRenderer.invoke("settings:reset"),
  logTail: (n) => ipcRenderer.invoke("log:tail", n),
  capturePreview: (which) => ipcRenderer.invoke("app:capture", which),

  // Windows extras
  notify: (title, body) => ipcRenderer.invoke("app:notify", title, body),
  contextMenu: {
    set: (enable) => ipcRenderer.invoke("context:set", enable),
    status: () => ipcRenderer.invoke("context:status"),
  },

  // Updates (manual check only)
  checkUpdates: () => ipcRenderer.invoke("updates:check"),

  // Called by the main process when the app is asked to open a real file
  // (double-click association, command line, tray menu, second instance).
  onOpenPath: (cb) => {
    ipcRenderer.on("open-path", (_event, p) => cb(p));
  },
  onOpenSettings: (cb) => {
    ipcRenderer.on("open-settings", () => cb());
  },
  onSettingsChanged: (cb) => {
    ipcRenderer.on("settings-changed", (_e, s) => cb(s));
  },
};

contextBridge.exposeInMainWorld("fastlock", api);
