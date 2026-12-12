"use strict";

// Secure bridge between the renderer (React) and the Electron main process.
// The renderer only ever calls these high-level methods — it never touches
// Node.js / Electron internals directly.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

const api = {
  // Filesystem / dialogs
  openFile: () => ipcRenderer.invoke("dialog:openFile"),
  openDirectory: () => ipcRenderer.invoke("dialog:openDirectory"),
  pathForFile: (file) => webUtils.getPathForFile(file),
  stat: (p) => ipcRenderer.invoke("fs:stat", p),
  readText: (p) => ipcRenderer.invoke("fs:readText", p),
  readDir: (p) => ipcRenderer.invoke("fs:readDir", p),
  saveText: (defaultName, content) => ipcRenderer.invoke("fs:saveText", defaultName, content),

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

  // Recents / pins session
  addRecent: (p) => ipcRenderer.invoke("recent:add", p),
  listRecents: () => ipcRenderer.invoke("recent:list"),

  // Windows extras
  notify: (title, body) => ipcRenderer.invoke("app:notify", title, body),
  contextMenu: {
    set: (enable) => ipcRenderer.invoke("context:set", enable),
    status: () => ipcRenderer.invoke("context:status"),
  },

  // Updates (manual check only)
  checkUpdates: () => ipcRenderer.invoke("updates:check"),

  // Settings / privacy / logs (v1.3.0)
  settingsGet: () => ipcRenderer.invoke("settings:get"),
  settingsSet: (patch) => ipcRenderer.invoke("settings:set", patch),
  settingsReset: () => ipcRenderer.invoke("settings:reset"),
  settingsExport: () => ipcRenderer.invoke("settings:export"),
  settingsImport: () => ipcRenderer.invoke("settings:import"),
  onSettings: (cb) => {
    const listener = (_event, s) => cb(s);
    ipcRenderer.on("settings:changed", listener);
    return () => ipcRenderer.removeListener("settings:changed", listener);
  },
  privacyClear: (kinds) => ipcRenderer.invoke("privacy:clear", kinds),
  logAdd: (entry) => ipcRenderer.invoke("log:add", entry),
  logGet: () => ipcRenderer.invoke("log:get"),
  hotkeyStatus: () => ipcRenderer.invoke("hotkey:status"),
  copyPng: (dataUrl) => ipcRenderer.invoke("clipboard:writeImage", dataUrl),
  copyText: (text) => ipcRenderer.invoke("clipboard:writeText", text),
  openExternal: (url) => ipcRenderer.invoke("shell:external", url),

  // Floating preview window
  previewOpen: (p) => ipcRenderer.invoke("preview:open", p),
  previewReady: () => ipcRenderer.send("preview:ready"),
  previewShown: (info) => ipcRenderer.invoke("preview:shown", info),
  previewPin: (on) => ipcRenderer.invoke("preview:pin", on),
  previewOpacity: (v) => ipcRenderer.invoke("preview:opacity", v),
  previewHide: () => ipcRenderer.invoke("preview:hide"),
  previewOpenMain: (p) => ipcRenderer.invoke("preview:openMain", p),
  onPreviewShow: (cb) => {
    const listener = (_event, p) => cb(p);
    ipcRenderer.on("preview:show", listener);
    return () => ipcRenderer.removeListener("preview:show", listener);
  },

  // Called by the main process when the app is asked to open a real file
  // (double-click association, command line, tray menu, second instance).
  onOpenPath: (cb) => {
    const listener = (_event, p) => cb(p);
    ipcRenderer.on("open-path", listener);
    ipcRenderer.send("open-path:ready");
    return () => ipcRenderer.removeListener("open-path", listener);
  },
};

contextBridge.exposeInMainWorld("fastlock", api);
