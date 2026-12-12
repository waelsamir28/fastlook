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
