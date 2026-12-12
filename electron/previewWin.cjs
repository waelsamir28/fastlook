"use strict";

// Floating always-on-top preview window (item 1). Frameless, themed by the
// renderer (#preview route), remembers its position plus a smart size per
// file type, opacity and pin state — all persisted in the settings store.
const path = require("node:path");
const { BrowserWindow } = require("electron");

// Default content sizes per file type when the user has not resized yet.
const DEFAULT_SIZES = {
  image: { width: 480, height: 480 },
  pdf: { width: 640, height: 800 },
  video: { width: 640, height: 400 },
  audio: { width: 460, height: 360 },
  archive: { width: 540, height: 620 },
  office: { width: 660, height: 720 },
  code: { width: 580, height: 680 },
  text: { width: 580, height: 680 },
  design: { width: 560, height: 560 },
  unknown: { width: 520, height: 480 },
  folder: { width: 640, height: 480 },
};

function createPreviewController({ settings, indexFile, preloadPath, onOpenInMain }) {
  /** @type {BrowserWindow | null} */
  let win = null;
  let pendingPath = null;
  let currentType = "unknown";
  let saveTimer = null;
  let ignoreResizeUntil = 0;

  function applyBoundsFromSettings() {
    if (!win) return;
    const b = settings.get().floating.bounds;
    if (b) {
      const area = require("electron").screen.getDisplayNearestPoint(require("electron").screen.getCursorScreenPoint()).workArea;
      // keep the window on a visible display even if the monitor layout changed
      const x = Math.min(Math.max(b.x, area.x - 200), area.x + area.width - 80);
      const y = Math.min(Math.max(b.y, area.y), area.y + area.height - 60);
      win.setPosition(x, y);
    }
    applyChrome();
  }

  /** Pin + opacity only — safe to re-apply on every settings change. */
  function applyChrome() {
    if (!win || win.isDestroyed()) return;
    win.setAlwaysOnTop(settings.get().floating.pin);
    win.setOpacity(settings.get().floating.opacity);
  }

  function sizeFor(type, aspect) {
    const stored = settings.get().floating.sizes[type];
    if (stored) return stored;
    const def = DEFAULT_SIZES[type] || DEFAULT_SIZES.unknown;
    if (type === "image" && Number.isFinite(aspect) && aspect > 0) {
      const width = 480;
      return { width, height: Math.round(Math.min(760, Math.max(300, width * aspect))) };
    }
    return def;
  }

  function create() {
    if (win && !win.isDestroyed()) return win;
    const def = DEFAULT_SIZES.unknown;
    win = new BrowserWindow({
      width: def.width,
      height: def.height,
      show: false,
      frame: false,
      resizable: true,
      skipTaskbar: false,
      backgroundColor: "#0b1220",
      title: "ALG-FASTLOCK",
      webPreferences: {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.setAlwaysOnTop(settings.get().floating.pin);
    win.setOpacity(settings.get().floating.opacity);

    // The floating window is just as locked down as the main one.
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());

    // Persist the shared position + current type size while the user drags.
    const scheduleSave = () => {
      if (!win || win.isDestroyed()) return;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!win || win.isDestroyed() || Date.now() < ignoreResizeUntil) return;
        const [width, height] = win.getBounds ? [win.getBounds().width, win.getBounds().height] : [0, 0];
        const [x, y] = win.getPosition();
        const sizes = { ...settings.get().floating.sizes };
        if (width >= 240 && height >= 180) sizes[currentType] = { width, height };
        settings.set({ floating: { bounds: { x, y }, sizes } });
      }, 350);
    };
    win.on("moved", scheduleSave);
    win.on("resized", scheduleSave);

    win.on("closed", () => { win = null; });

    win.loadFile(indexFile, { hash: "preview" });
    return win;
  }

  function send(channel, payload) {
    if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
      win.webContents.send(channel, payload);
    }
  }

  return {
    /** Show (or create) the floating window for a real file path. */
    show(p) {
      if (!p) return;
      pendingPath = p;
      const w = create();
      applyBoundsFromSettings();
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
      send("preview:show", pendingPath);
    },
    hide() {
      if (win && !win.isDestroyed()) win.hide();
    },
    toggle() {
      if (!win || win.isDestroyed()) return;
      if (win.isVisible()) win.hide();
      else { applyBoundsFromSettings(); win.show(); }
    },
    destroy() {
      clearTimeout(saveTimer);
      if (win && !win.isDestroyed()) win.destroy();
      win = null;
    },
    isVisible: () => !!win && win.isVisible(),
    applyChrome,
    handleIpc(ipcMain) {
      // Only the floating window itself may talk to us.
      const fromPreview = (event) => !!win && !win.isDestroyed() && event.sender === win.webContents;
      // The renderer finished mounting — hand over the file that queued us.
      ipcMain.on("preview:ready", (event) => {
        if (fromPreview(event) && pendingPath) {
          event.sender.send("preview:show", pendingPath);
          pendingPath = null;
        }
      });
      ipcMain.handle("preview:shown", (event, info) => {
        if (!fromPreview(event)) return;
        if (!info || typeof info !== "object") return;
        currentType = String(info.type || "unknown");
        if (!win || win.isDestroyed()) return;
        // User-resized sizes (saved by move/resize listeners) win; otherwise
        // size smartly for the type (images use their aspect ratio).
        const target = sizeFor(currentType, Number(info.aspect));
        ignoreResizeUntil = Date.now() + 500;
        win.setContentSize(target.width, target.height, true);
      });
      ipcMain.handle("preview:pin", (event, on) => {
        if (!fromPreview(event)) return false;
        const pin = !!on;
        if (win && !win.isDestroyed()) win.setAlwaysOnTop(pin);
        settings.set({ floating: { pin } });
        return pin;
      });
      ipcMain.handle("preview:opacity", (event, value) => {
        if (!fromPreview(event)) return 1;
        const opacity = Math.min(1, Math.max(0.35, Number(value) || 1));
        if (win && !win.isDestroyed()) win.setOpacity(opacity);
        settings.set({ floating: { opacity } });
        return opacity;
      });
      ipcMain.handle("preview:hide", (event) => {
        if (!fromPreview(event)) return false;
        this.hide();
        return true;
      });
      ipcMain.handle("preview:openMain", (event, p) => {
        if (!fromPreview(event)) return false;
        if (typeof p === "string" && p) onOpenInMain(p);
        return true;
      });
      ipcMain.handle("preview:state", () => ({
        visible: this.isVisible(),
        ...settings.get().floating,
      }));
    },
  };
}

module.exports = { createPreviewController, DEFAULT_SIZES };
