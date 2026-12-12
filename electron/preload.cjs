"use strict";

// Secure bridge between the renderer (React) and the Electron main process.
// The renderer only ever calls these high-level methods — it never touches
// Node.js / Electron internals directly.
const { contextBridge, ipcRenderer } = require("electron");

const api = {
  openFile: () => ipcRenderer.invoke("dialog:openFile"),
  openDirectory: () => ipcRenderer.invoke("dialog:openDirectory"),
  stat: (p) => ipcRenderer.invoke("fs:stat", p),
  readText: (p) => ipcRenderer.invoke("fs:readText", p),
  readDir: (p) => ipcRenderer.invoke("fs:readDir", p),
  archiveEntries: (p) => ipcRenderer.invoke("fs:archiveEntries", p),
  openDefault: (p) => ipcRenderer.invoke("shell:open", p),
  showInFolder: (p) => ipcRenderer.invoke("shell:showItem", p),
  specialDirs: () => ipcRenderer.invoke("fs:specialDirs"),
  addRecent: (p) => ipcRenderer.invoke("recent:add", p),
  listRecents: () => ipcRenderer.invoke("recent:list"),

  // Called by the main process when the app is asked to open a real file
  // (double-click association, command line, tray menu, second instance).
  onOpenPath: (cb) => {
    ipcRenderer.on("open-path", (_event, p) => cb(p));
  },
};

contextBridge.exposeInMainWorld("fastlock", api);
