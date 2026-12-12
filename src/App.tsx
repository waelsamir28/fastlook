import { useCallback, useEffect, useRef, useState } from "react";
import {
  Zap, Search, Folder, HardDrive, Clock3, ExternalLink, FolderOpen, Home, ChevronRight,
  Upload, ArrowUp, FileWarning, Star, Copy, ArrowRight, List, LayoutGrid, ArrowDownUp,
  Settings, X, Eye, PictureInPicture2,
} from "lucide-react";
import { toPng } from "html-to-image";
import {
  FileGlyph, CodeViewer, ImageViewer, PdfViewer, MediaViewer, ArchiveViewer,
  OfficeViewer, FallbackViewer, VirtualList,
} from "./components/Viewers";
import {
  fastlockUrl, formatBytes, formatDate, typeOfFile, typeLabel,
  type FileInfo, type VFile, type FileType, type OfficeData,
} from "./data";
import { crumbsOf, parentOf } from "./navigation";
import { useApp } from "./settings";
import SettingsPage from "./SettingsPage";
import type { MsgKey } from "./i18n";

declare global {
  interface Window {
    fastlock: {
      openFile: () => Promise<string | null>;
      openDirectory: () => Promise<string | null>;
      stat: (p: string) => Promise<FileInfo>;
      readText: (p: string) => Promise<string>;
      readDir: (p: string) => Promise<FileInfo[]>;
      saveText: (defaultName: string, content: string) => Promise<string | null>;
      archiveEntries: (p: string) => Promise<{ name: string; size: number }[]>;
      extractArchiveEntry: (p: string, entry: string) => Promise<string>;
      extractArchiveEntries: (p: string, names: string[]) => Promise<{ canceled?: boolean; done: number; failed: string[]; dest?: string }>;
      checkArchiveIntegrity: (p: string) => Promise<{ total: number; ok: number; failed: { name: string; error: string }[]; skipped: number; single?: boolean }>;
      parseOffice: (p: string) => Promise<OfficeData | null>;
      openDefault: (p: string) => Promise<void>;
      showInFolder: (p: string) => Promise<void>;
      openDefaultApps: () => Promise<boolean>;
      pathForFile: (file: File) => string;
      specialDirs: () => Promise<{ name: string; path: string }[]>;
      addRecent: (p: string) => Promise<boolean>;
      listRecents: () => Promise<string[]>;
      notify: (title: string, body: string) => Promise<boolean>;
      contextMenu: {
        set: (enable: boolean) => Promise<{ ok: boolean; enabled?: boolean; error?: string }>;
        status: () => Promise<boolean>;
      };
      checkUpdates: () => Promise<{ status: string; version?: string; message?: string }>;
      onOpenPath: (cb: (p: string) => void) => () => void;
      // v1.3.0 — settings / privacy / logs / floating preview
      settingsGet: () => Promise<{
        settings: import("./settings").AppSettings;
        hotkey: string | null;
        version: string;
        startAtLoginActual: boolean;
      }>;
      settingsSet: (patch: Record<string, unknown>) => Promise<{ settings: import("./settings").AppSettings; hotkey: string | null }>;
      settingsReset: () => Promise<import("./settings").AppSettings>;
      settingsExport: () => Promise<string | null>;
      settingsImport: () => Promise<{ canceled?: boolean; error?: string; settings?: import("./settings").AppSettings }>;
      onSettings: (cb: (s: import("./settings").AppSettings) => void) => () => void;
      privacyClear: (kinds: string[]) => Promise<string[]>;
      logAdd: (entry: { source?: string; message?: string; stack?: string }) => Promise<boolean>;
      logGet: () => Promise<{ version: string; platform: string; arch: string; entries: { t: string; source: string; message: string; stack?: string }[] }>;
      hotkeyStatus: () => Promise<{ registered: string | null; requested: string }>;
      copyPng: (dataUrl: string) => Promise<boolean>;
      copyText: (text: string) => Promise<boolean>;
      openExternal: (url: string) => Promise<boolean>;
      previewOpen: (p: string) => Promise<boolean>;
      previewReady: () => void;
      previewShown: (info: { type: string; aspect?: number }) => Promise<void>;
      previewPin: (on: boolean) => Promise<boolean>;
      previewOpacity: (v: number) => Promise<number>;
      previewHide: () => Promise<boolean>;
      previewOpenMain: (p: string) => Promise<boolean>;
      onPreviewShow: (cb: (p: string) => void) => () => void;
    };
  }
}

type View = "home" | "folder" | "preview" | "settings";
type BackTarget = { kind: "home" } | { kind: "folder"; path: string } | { kind: "file"; path: string } | null;
type Pin = { path: string; name: string; ext: string; type: FileType };
type SortKey = "name" | "size" | "date";

function toTarget(view: View, folderPath: string | null, current: VFile | null): BackTarget {
  if (view === "folder" && folderPath) return { kind: "folder", path: folderPath };
  if (view === "preview" && current) return { kind: "file", path: current.id };
  return { kind: "home" };
}

/** Running outside Electron (plain browser) — the bridge methods stay inert. */
function browserBridge(): Window["fastlock"] {
  const unavailable = () => Promise.reject(new Error("شغّل التطبيق من ملف EXE لاستخدام هذه الميزة"));
  const defaultSettings = {
    theme: "dark", accent: "violet", lang: "ar", closeBehavior: "tray",
    startAtLogin: false, globalHotkey: "Ctrl+Alt+Space", thumbCache: true,
    floating: { theme: "glass", opacity: 1, pin: true, bounds: null, sizes: {} },
  } as import("./settings").AppSettings;
  return {
    openFile: async () => null,
    openDirectory: async () => null,
    pathForFile: () => "",
    stat: unavailable as Window["fastlock"]["stat"],
    readText: unavailable as Window["fastlock"]["readText"],
    readDir: unavailable as Window["fastlock"]["readDir"],
    saveText: async () => null,
    archiveEntries: async () => [],
    extractArchiveEntry: unavailable as Window["fastlock"]["extractArchiveEntry"],
    extractArchiveEntries: async () => ({ canceled: true, done: 0, failed: [] }),
    checkArchiveIntegrity: async () => ({ total: 0, ok: 0, failed: [], skipped: 0 }),
    parseOffice: async () => null,
    openDefault: async () => {},
    showInFolder: async () => {},
    openDefaultApps: async () => false,
    specialDirs: async () => [],
    addRecent: async () => false,
    listRecents: async () => [],
    notify: async () => false,
    contextMenu: { set: async () => ({ ok: false, error: "غير متاح خارج التطبيق" }), status: async () => false },
    checkUpdates: async () => ({ status: "dev" }),
    onOpenPath: () => () => {},
    settingsGet: async () => ({ settings: defaultSettings, hotkey: null, version: "dev", startAtLoginActual: false }),
    settingsSet: async () => ({ settings: defaultSettings, hotkey: null }),
    settingsReset: async () => defaultSettings,
    settingsExport: async () => null,
    settingsImport: async () => ({ canceled: true }),
    onSettings: () => () => {},
    privacyClear: async () => [],
    logAdd: async () => false,
    logGet: async () => ({ version: "dev", platform: "browser", arch: "", entries: [] }),
    hotkeyStatus: async () => ({ registered: null, requested: "Ctrl+Alt+Space" }),
    copyPng: async () => false,
    copyText: async () => false,
    openExternal: async () => false,
    previewOpen: async () => false,
    previewReady: () => {},
    previewShown: async () => {},
    previewPin: async (on) => on,
    previewOpacity: async (v) => v,
    previewHide: async () => true,
    previewOpenMain: async () => false,
    onPreviewShow: () => () => {},
  };
}

const FILTERS: { id: string; labelKey: MsgKey; types: FileType[] }[] = [
  { id: "all", labelKey: "filter.all", types: [] },
  { id: "image", labelKey: "filter.image", types: ["image", "design"] },
  { id: "pdf", labelKey: "filter.pdf", types: ["pdf"] },
  { id: "video", labelKey: "filter.video", types: ["video"] },
  { id: "audio", labelKey: "filter.audio", types: ["audio"] },
  { id: "archive", labelKey: "filter.archive", types: ["archive"] },
  { id: "text", labelKey: "filter.text", types: ["text", "code"] },
  { id: "office", labelKey: "filter.office", types: ["office"] },
];

const SORTS: [SortKey, MsgKey][] = [["name", "sort.name"], ["size", "sort.size"], ["date", "sort.date"]];

export default function App() {
  const fl: Window["fastlock"] = window.fastlock ?? browserBridge();
  const { s, t } = useApp();
  const [view, setView] = useState<View>("home");
  const [current, setCurrent] = useState<VFile | null>(null);
  const [folderPath, setFolderPath] = useState<string | null>(null);
  const [children, setChildren] = useState<FileInfo[]>([]);
  const [query, setQuery] = useState("");
  const [specials, setSpecials] = useState<{ name: string; path: string }[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // grid (thumbnails) / list (virtualized) folder modes
  const [folderMode, setFolderMode] = useState<"grid" | "list">("grid");
  // type filter + sort
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  // keyboard active row + reading font size
  const [activeIdx, setActiveIdx] = useState(-1);
  const [textSize, setTextSize] = useState(13);
  // pinned favorites (localStorage)
  const [pins, setPins] = useState<Pin[]>(() => {
    try { return JSON.parse(localStorage.getItem("fastlock.pins") || "[]"); } catch { return []; }
  });
  // session restore + navigation back stack (a real stack — a single
  // "previous target" gets overwritten on every back and ping-pongs forever)
  const historyRef = useRef<BackTarget[]>([]);
  const restoredRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef<View>("home");
  viewRef.current = view;
  // focus mode (item 16) + settings return view
  const [focusMode, setFocusMode] = useState(false);
  const prevViewRef = useRef<View>("home");

  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const refreshRecents = useCallback(async () => {
    try { setRecents(await fl.listRecents()); } catch { /* ignore */ }
  }, [fl]);

  const openPath = useCallback(
    async (p: string, opts?: { recent?: boolean; back?: boolean }) => {
      if (!p) return;
      const prev = { view, folderPath, current };
      if (!opts?.back) {
        historyRef.current.push(toTarget(prev.view, prev.folderPath, prev.current));
        if (historyRef.current.length > 50) historyRef.current.shift();
      }
      setLoading(true);
      try {
        const info = await fl.stat(p);
        if (info.isDir) {
          const kids = await fl.readDir(p);
          setFolderPath(p);
          setChildren(kids);
          setCurrent(null);
          setView("folder");
          setQuery("");
          setFilter("all");
          setActiveIdx(-1);
        } else {
          const type: FileType = typeOfFile(info.ext);
          const v: VFile = {
            id: p,
            name: info.name,
            ext: info.ext,
            type,
            size: formatBytes(info.sizeBytes),
            sizeBytes: info.sizeBytes,
            modified: formatDate(info.modified),
          };
          if (type === "image" || type === "pdf" || type === "video" || type === "audio") {
            v.src = fastlockUrl(p);
          }
          if (type === "code" || type === "text") v.text = await fl.readText(p);
          if (type === "archive") v.archiveEntries = await fl.archiveEntries(p);
          if (type === "office") {
            try { v.office = (await fl.parseOffice(p)) || undefined; } catch { v.office = undefined; }
          }
          setCurrent(v);
          setFolderPath(null);
          setView("preview");
          try { localStorage.setItem("fastlock.lastFile", p); } catch { /* ignore */ }
          if (info.sizeBytes > 200 * 1024 * 1024) {
            void fl.notify(t("notify.largeFile"), `${info.name} — ${formatBytes(info.sizeBytes)}`);
          }
        }
        if (opts?.recent !== false) {
          await fl.addRecent(p);
          await refreshRecents();
        }
      } catch (e: any) {
        showToast(t("toast.openFail", { msg: e?.message || e }));
      } finally {
        setLoading(false);
      }
    },
    [showToast, refreshRecents, t, view, folderPath, current, fl]
  );

  // Keep the latest openPath reachable from long-lived listeners without
  // re-subscribing whenever view/current/folder change.
  const openPathRef = useRef(openPath);
  openPathRef.current = openPath;

  const goHome = useCallback(() => {
    setView("home");
    setFolderPath(null);
    setCurrent(null);
    setQuery("");
    setFilter("all");
    setActiveIdx(-1);
    historyRef.current = [];
  }, []);

  const openSettings = useCallback(() => {
    prevViewRef.current = view === "settings" ? "home" : view;
    setView("settings");
  }, [view]);

  const closeSettings = useCallback(() => {
    setView(prevViewRef.current === "settings" ? "home" : prevViewRef.current);
  }, []);

  const goBack = useCallback(() => {
    if (view === "settings") { closeSettings(); return; }
    if (view === "home") return;
    const prev = historyRef.current.pop();
    if (!prev || prev.kind === "home") {
      goHome();
    } else {
      void openPath(prev.path, { recent: false, back: true });
    }
  }, [view, goHome, openPath, closeSettings]);

  // Restore the last previewed file shortly after startup.
  useEffect(() => {
    const timer = setTimeout(async () => {
      if (restoredRef.current || viewRef.current !== "home") return;
      restoredRef.current = true;
      try {
        const last = localStorage.getItem("fastlock.lastFile");
        if (!last) return;
        const info = await fl.stat(last);
        if (info && !info.isDir) {
          await openPathRef.current(last, { recent: false, back: true });
          showToast(t("toast.resumed"));
        }
      } catch { /* file gone — ignore */ }
    }, 900);
    return () => clearTimeout(timer);
  }, [fl, showToast, t]);

  useEffect(() => {
    fl.specialDirs().then(setSpecials).catch(() => {});
    refreshRecents();
  }, [fl, refreshRecents]);

  // Subscribe exactly once; the preload returns an unsubscribe function.
  useEffect(() => fl.onOpenPath((p) => { void openPathRef.current(p); }), [fl]);

  // Renderer error feed for Settings → Privacy (item 20).
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      void fl.logAdd({ source: "renderer", message: e.message, stack: e.error?.stack });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as any;
      void fl.logAdd({ source: "renderer-rejection", message: String(r?.message || r), stack: r?.stack });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [fl]);

  // Privacy center clears localStorage on the main side — resync pins.
  useEffect(() => {
    const h = () => {
      try { setPins(JSON.parse(localStorage.getItem("fastlock.pins") || "[]")); } catch { setPins([]); }
    };
    window.addEventListener("fastlock:data-changed", h);
    return () => window.removeEventListener("fastlock:data-changed", h);
  }, []);

  const openFileDialog = async () => {
    const p = await fl.openFile();
    if (p) openPath(p);
  };
  const openFolderDialog = async () => {
    const p = await fl.openDirectory();
    if (p) openPath(p);
  };

  // Preview a file that lives inside an archive (extract to temp).
  const previewArchiveEntry = useCallback(async (entryName: string) => {
    if (!current) return;
    try {
      setLoading(true);
      const tmp = await fl.extractArchiveEntry(current.id, entryName);
      await openPath(tmp, { recent: false });
    } catch (e: any) {
      showToast(t("toast.archPreviewFail", { msg: e?.message || e }));
    } finally {
      setLoading(false);
    }
  }, [current, openPath, showToast, t]);

  // Arrow-key sibling navigation inside the preview.
  const navigateSibling = useCallback(async (dir: 1 | -1) => {
    if (!current) return;
    const parent = parentOf(current.id);
    if (!parent) return;
    try {
      const list = (await fl.readDir(parent)).filter((f) => !f.isDir);
      const idx = list.findIndex((f) => f.path === current.id);
      const next = list[idx + dir];
      if (next) await openPath(next.path, { recent: false });
    } catch { /* ignore */ }
  }, [current, openPath, fl]);

  // Focus mode (item 16): hide all chrome + fullscreen for long reading.
  const toggleFocus = useCallback(() => {
    setFocusMode((f) => {
      const next = !f;
      try {
        if (next) void document.documentElement.requestFullscreen?.().catch(() => {});
        else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      } catch { /* ignore */ }
      return next;
    });
  }, []);

  useEffect(() => {
    const h = () => { if (!document.fullscreenElement) setFocusMode(false); };
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inInput = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (e.key === "Escape") {
        if (inInput) { (el as HTMLInputElement).blur(); return; }
        if (focusMode) { toggleFocus(); return; }
        goBack();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "o" && !e.shiftKey) { e.preventDefault(); openFileDialog(); return; }
        if ((e.key === "O" && e.shiftKey) || e.key === "e") { e.preventDefault(); openFolderDialog(); return; }
        if (e.key === "f") { e.preventDefault(); searchRef.current?.focus(); return; }
        if (e.key === "F" && e.shiftKey) { e.preventDefault(); toggleFocus(); return; }
        if (e.key === "=" || e.key === "+") { e.preventDefault(); setTextSize((v) => Math.min(30, v + 1)); return; }
        if (e.key === "-") { e.preventDefault(); setTextSize((v) => Math.max(9, v - 1)); return; }
        return;
      }
      if (inInput) return;
      // Space → floating quick preview of the selected/current file (item 6).
      if (e.code === "Space") {
        if (view === "preview" && current) {
          e.preventDefault();
          void fl.previewOpen(current.id);
          return;
        }
        if (view === "folder" && activeIdx >= 0 && filtered[activeIdx]) {
          e.preventDefault();
          void fl.previewOpen(filtered[activeIdx].path);
          return;
        }
      }
      if (view === "preview" && current && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        navigateSibling(e.key === "ArrowRight" ? 1 : -1);
        return;
      }
      if (view === "folder" && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const max = filtered.length - 1;
        if (max < 0) return;
        setActiveIdx((i) => {
          const n = e.key === "ArrowDown" ? Math.min(max, i + 1) : Math.max(0, i - 1);
          requestAnimationFrame(() => {
            document.querySelector(`[data-idx="${n}"]`)?.scrollIntoView({ block: "nearest" });
          });
          return n;
        });
        return;
      }
      if (view === "folder" && e.key === "Enter" && activeIdx >= 0 && filtered[activeIdx]) {
        openPath(filtered[activeIdx].path);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    // File.path was removed from Chromium — the bridge uses webUtils instead.
    let p = "";
    try { p = fl.pathForFile(f); } catch { /* ignore */ }
    if (p) void openPath(p);
  };

  // Filter + search + sort pipeline (folders always stay visible).
  const filtered = (() => {
    const q = query.trim().toLowerCase();
    const group = FILTERS.find((f) => f.id === filter);
    let list = children.filter((c) => {
      if (c.isDir) return true;
      if (group && group.types.length && !group.types.includes(typeOfFile(c.ext))) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      return true;
    });
    const cmp = (a: FileInfo, b: FileInfo) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let r = 0;
      if (sort.key === "name") r = a.name.localeCompare(b.name, "ar");
      else if (sort.key === "size") r = a.sizeBytes - b.sizeBytes;
      else r = a.modified.localeCompare(b.modified);
      return r * sort.dir;
    };
    list = [...list].sort(cmp);
    return list;
  })();

  // Pins.
  const persistPins = (next: Pin[]) => {
    setPins(next);
    try { localStorage.setItem("fastlock.pins", JSON.stringify(next)); } catch { /* ignore */ }
  };
  const pinned = !!current && pins.some((x) => x.path === current.id);
  const togglePin = () => {
    if (!current) return;
    if (pinned) persistPins(pins.filter((x) => x.path !== current.id));
    else persistPins([...pins, { path: current.id, name: current.name, ext: current.ext, type: current.type }]);
    showToast(pinned ? t("file.unpin") : t("file.pinned"));
  };

  // The top search box drives the folder list in folder view and the recents
  // list at home — the placeholder promises both.
  const recentsQuery = view === "home" ? query.trim().toLowerCase() : "";
  const shownRecents = recentsQuery
    ? recents.filter((p) => {
        const base = p.split(/[\\/]/).pop() || p;
        return base.toLowerCase().includes(recentsQuery) || p.toLowerCase().includes(recentsQuery);
      })
    : recents;

  const thumbUrl = (p: string) => fastlockUrl(p) + (s.thumbCache ? "&thumb=1" : "");

  const copyPreviewPng = async () => {
    const node = document.getElementById("preview-shot");
    if (!node) return;
    try {
      const dataUrl = await toPng(node, { pixelRatio: 2, backgroundColor: "#0b1220" });
      const ok = await fl.copyPng(dataUrl);
      showToast(ok ? t("toast.pngCopied") : t("toast.pngFail"));
    } catch {
      showToast(t("toast.pngFail"));
    }
  };

  const renderViewer = () => {
    if (!current) return null;
    switch (current.type) {
      case "image": return <ImageViewer file={current} />;
      case "pdf": return <PdfViewer file={current} />;
      case "video": case "audio": return <MediaViewer file={current} />;
      case "archive": return <ArchiveViewer file={current} onPreviewEntry={previewArchiveEntry} toast={showToast} notify={(ti, bo) => void fl.notify(ti, bo)} />;
      case "code": case "text": return <CodeViewer file={current} fontSize={textSize} setFontSize={setTextSize} />;
      case "office": return current.office ? <OfficeViewer file={current} /> : <FallbackViewer file={current} />;
      default: return <FallbackViewer file={current} />;
    }
  };

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--bg)] text-zinc-100"
      style={{ fontFamily: "Cairo, sans-serif" }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      {/* Top bar (hidden in focus mode) */}
      {!focusMode && (
        <div className="flex items-center gap-3 px-4 py-2.5 bg-zinc-900/80 border-b border-white/10 backdrop-blur-xl shrink-0">
          <button onClick={goHome} className="flex items-center gap-2 group">
            <span className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40 group-hover:scale-105 transition"><Zap className="w-5 h-5 text-white" /></span>
            <div className="text-start leading-tight">
              <p className="font-black text-sm text-white">ALG-FASTLOCK</p>
              <p className="text-[10px] text-zinc-400">{t("app.tagline")}</p>
            </div>
          </button>

          {view !== "home" && (
            <button onClick={goBack} title={t("nav.back")} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition">
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          <button onClick={openFileDialog} className="ms-1 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold shadow-lg shadow-violet-600/30 transition">
            <FolderOpen className="w-4 h-4" /> {t("nav.openFile")}
          </button>
          <button onClick={openFolderDialog} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
            <Folder className="w-4 h-4" /> {t("nav.openFolder")}
          </button>

          {view !== "settings" && (
            <button
              onClick={toggleFocus}
              title={t("nav.focus")}
              className={`p-2 rounded-xl transition ${focusMode ? "bg-violet-600 text-white" : "bg-white/10 hover:bg-white/15 text-white"}`}
            >
              <Eye className="w-4 h-4" />
            </button>
          )}

          {view !== "settings" && (
            <div className="me-auto flex items-center gap-2 bg-white/10 border border-white/10 rounded-xl px-3 py-2 w-64">
              <Search className="w-4 h-4 text-zinc-400" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActiveIdx(-1); }}
                placeholder={folderPath ? t("search.folder") : t("search.recents")}
                className="bg-transparent outline-none text-sm text-white placeholder:text-zinc-500 w-full"
              />
            </div>
          )}
          {view === "settings" && <div className="me-auto" />}
        </div>
      )}

      {loading && <div className="h-0.5 bg-violet-500 animate-pulse shrink-0" />}

      <div className="flex-1 flex min-h-0">
        {view === "settings" ? (
          <SettingsPage onClose={closeSettings} toast={showToast} />
        ) : (
          <>
            {/* Sidebar (hidden in focus mode) */}
            {!focusMode && (
              <aside className="w-64 shrink-0 bg-zinc-900/50 border-e border-white/10 p-3 overflow-auto">
                <p className="px-2 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("side.quick")}</p>
                {specials.map((sp) => (
                  <button key={sp.path} onClick={() => openPath(sp.path)} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-start hover:bg-white/10 text-zinc-200 text-sm transition">
                    <HardDrive className="w-4 h-4 text-violet-400 shrink-0" />
                    <span className="truncate" dir="ltr">{sp.name}</span>
                  </button>
                ))}

                {pins.length > 0 && (
                  <>
                    <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("side.pinned")}</p>
                    {pins.map((pin) => (
                      <div key={pin.path} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 transition">
                        <button onClick={() => openPath(pin.path)} className="flex items-center gap-2.5 flex-1 min-w-0 text-start">
                          <Star className="w-3.5 h-3.5 text-amber-400 shrink-0 fill-amber-400" />
                          <span className="truncate text-[12px] text-zinc-300" dir="ltr">{pin.name}</span>
                        </button>
                        <button onClick={() => persistPins(pins.filter((x) => x.path !== pin.path))}
                          className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition" title={t("file.unpin")}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </>
                )}

                <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("side.recents")}</p>
                {shownRecents.length === 0 && <p className="px-2 text-zinc-600 text-xs">{recents.length ? t("side.noMatch") : t("side.noRecents")}</p>}
                {shownRecents.map((p) => {
                  const base = p.split(/[\\/]/).pop() || p;
                  return (
                    <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 text-start transition">
                      <Clock3 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="truncate text-[12px] text-zinc-300" dir="ltr">{base}</span>
                    </button>
                  );
                })}

                {/* Full settings page (items 3, 4, 10, 12, 13, 14, 15, 20) */}
                <button onClick={openSettings} className="mt-5 w-full flex items-center gap-2.5 px-2 pt-4 pb-2 border-t border-white/10 text-zinc-300 hover:text-white text-sm transition">
                  <Settings className="w-4 h-4 text-violet-400 shrink-0" />
                  {t("nav.settings")}
                  <ChevronRight className="w-3.5 h-3.5 ms-auto text-zinc-600" />
                </button>

                <div className="mt-2 pt-3 border-t border-white/10 text-[10px] text-zinc-600 leading-relaxed">
                  <p>• {t("tips.open")}</p>
                  <p>• {t("tips.search")}</p>
                  <p>• {t("tips.arrows")}</p>
                  <p>• {t("tips.font")}</p>
                  <p>• {t("tips.tray")}</p>
                </div>
              </aside>
            )}

            {/* Main */}
            <main className="flex-1 min-w-0 flex">
              {view === "preview" && current && (
                <>
                  {/* key by file id so viewer state never leaks between files of the same type */}
                  <div key={current.id} id="preview-shot" className="flex-1 min-w-0">{renderViewer()}</div>
                  {!focusMode && (
                    <div className="w-80 shrink-0 border-s border-white/10 bg-zinc-900/60 p-4 overflow-auto">
                      <FileGlyph type={current.type} ext={current.ext} size="lg" />
                      <p className="text-white font-bold break-all mt-3 text-sm" dir="ltr">{current.name}</p>
                      <p className="text-zinc-400 text-xs mt-1">{typeLabel(current.type, s.lang)}</p>
                      <dl className="mt-4 space-y-2 text-xs">
                        <div className="flex justify-between gap-2"><dt className="text-zinc-500">{t("file.size")}</dt><dd className="text-zinc-200 mono" dir="ltr">{current.size}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-zinc-500">{t("file.modified")}</dt><dd className="text-zinc-200" dir="ltr">{current.modified}</dd></div>
                      </dl>
                      <p className="mt-3 text-[11px] text-zinc-500 break-all leading-relaxed" dir="ltr">{current.id}</p>
                      <div className="mt-4 space-y-2">
                        <button onClick={() => void fl.openDefault(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm transition"><ExternalLink className="w-4 h-4" /> {t("file.openDefault")}</button>
                        <button onClick={() => void fl.previewOpen(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm transition"><PictureInPicture2 className="w-4 h-4" /> {t("file.float")}</button>
                        <div className="flex gap-2">
                          <button onClick={togglePin} className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm transition ${pinned ? "bg-amber-500/20 border border-amber-400/40 text-amber-300" : "bg-white/10 hover:bg-white/15 text-white"}`}>
                            <Star className={`w-4 h-4 ${pinned ? "fill-amber-300" : ""}`} /> {pinned ? t("file.pinned") : t("file.pin")}
                          </button>
                          <button onClick={() => { void navigator.clipboard.writeText(current.id).then(() => showToast(t("toast.copied"))).catch(() => showToast(t("toast.copyFail"))); }}
                            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition">
                            <Copy className="w-4 h-4" /> {t("file.copyPath")}
                          </button>
                        </div>
                        <button onClick={() => void fl.showInFolder(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition"><Folder className="w-4 h-4" /> {t("file.showInFolder")}</button>
                        <button onClick={() => void copyPreviewPng()} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm transition"><Copy className="w-4 h-4" /> {t("file.copyPng")}</button>
                        {parentOf(current.id) && (
                          <button onClick={() => openPath(parentOf(current.id))} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm transition"><ArrowUp className="w-4 h-4" /> {t("file.parent")}</button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {view === "folder" && folderPath && (
                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex items-center gap-1 px-4 py-2 bg-white/5 border-b border-white/10 text-sm overflow-x-auto whitespace-nowrap shrink-0">
                    <button onClick={goHome} className="text-zinc-400 hover:text-white"><Home className="w-4 h-4 inline" /></button>
                    {crumbsOf(folderPath).map((c, i) => (
                      <span key={c.path} className="flex items-center gap-1">
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
                        <button onClick={() => openPath(c.path)} className={i === crumbsOf(folderPath).length - 1 ? "text-white font-bold" : "text-zinc-400 hover:text-white"} dir="ltr">{c.name}</button>
                      </span>
                    ))}
                    <div className="ms-auto flex items-center gap-1.5">
                      <button onClick={() => setFolderMode("grid")} title={t("folder.grid")} className={`p-1.5 rounded-lg transition ${folderMode === "grid" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><LayoutGrid className="w-4 h-4" /></button>
                      <button onClick={() => setFolderMode("list")} title={t("folder.list")} className={`p-1.5 rounded-lg transition ${folderMode === "list" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><List className="w-4 h-4" /></button>
                    </div>
                  </div>

                  {/* filter chips + sort */}
                  <div className="flex items-center gap-1.5 px-4 py-2 border-b border-white/10 overflow-x-auto whitespace-nowrap shrink-0">
                    {FILTERS.map((f) => (
                      <button key={f.id} onClick={() => { setFilter(f.id); setActiveIdx(-1); }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${filter === f.id ? "bg-violet-600 text-white" : "bg-white/5 text-zinc-400 hover:bg-white/10 border border-white/10"}`}>
                        {t(f.labelKey)}
                      </button>
                    ))}
                    <div className="ms-auto flex items-center gap-1">
                      {SORTS.map(([k, labelKey]) => (
                        <button key={k} onClick={() => setSort((sv) => sv.key === k ? { key: k, dir: sv.dir === 1 ? -1 : 1 } : { key: k, dir: 1 })}
                          className={`px-2 py-1 rounded-lg text-[11px] transition ${sort.key === k ? "bg-white/15 text-white font-bold" : "text-zinc-500 hover:text-zinc-300"}`}>
                          {t(labelKey)}{sort.key === k ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                        </button>
                      ))}
                      <ArrowDownUp className="w-3.5 h-3.5 text-zinc-600" />
                    </div>
                  </div>

                  <div className="flex-1 min-h-0">
                    {filtered.length === 0 ? (
                      <p className="text-zinc-600 text-sm mt-8 text-center">{t("folder.noMatch")}</p>
                    ) : folderMode === "grid" ? (
                      <div className="h-full overflow-auto p-4">
                        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                          {filtered.map((c, i) => {
                            const ft: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                            const isImg = ft === "image";
                            return (
                              <button key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                                className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition text-center ${i === activeIdx ? "bg-violet-600/30 border-violet-400/40" : "border-transparent hover:bg-white/5 hover:border-white/10"}`}
                                style={{ contentVisibility: "auto", containIntrinsicSize: "110px" }}>
                                {isImg ? (
                                  <div className="w-full h-16 rounded-lg overflow-hidden bg-sky-500/20 flex items-center justify-center">
                                    <img src={thumbUrl(c.path)} alt="" loading="lazy" className="w-full h-full object-cover" />
                                  </div>
                                ) : (
                                  <FileGlyph type={ft} ext={c.ext} />
                                )}
                                <span className="text-[11px] leading-tight text-center break-all line-clamp-2 text-zinc-200" dir="ltr">{c.name}</span>
                                <span className="text-[9px] text-zinc-500 mono">{c.isDir ? "" : formatBytes(c.sizeBytes)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <VirtualList
                        items={filtered}
                        rowH={40}
                        className="h-full overflow-auto py-1"
                        emptyText={t("folder.noMatch")}
                        renderRow={(c, i) => {
                          const ft: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                          return (
                            <div key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                              className={`h-10 flex items-center gap-3 px-4 mx-1 rounded-lg cursor-pointer ${i === activeIdx ? "bg-violet-600/30 border border-violet-400/40" : "hover:bg-white/5 border border-transparent"}`}>
                              <FileGlyph type={ft} ext={c.ext} size="sm" />
                              <span className="text-sm text-zinc-200 truncate flex-1" dir="ltr">{c.name}</span>
                              <span className="text-[11px] text-zinc-500 w-24 shrink-0">{typeLabel(ft, s.lang)}</span>
                              <span className="text-[11px] text-zinc-500 mono w-20 text-end shrink-0">{c.isDir ? "—" : formatBytes(c.sizeBytes)}</span>
                              <span className="text-[11px] text-zinc-600 w-32 text-end shrink-0 hidden lg:block" dir="ltr">{c.isDir ? "" : formatDate(c.modified)}</span>
                            </div>
                          );
                        }}
                      />
                    )}
                  </div>
                  <div className="px-4 py-1.5 bg-white/5 border-t border-white/10 text-[11px] text-zinc-500">
                    {t("folder.count", { n: filtered.length, total: children.length })}
                    {activeIdx >= 0 && filtered[activeIdx] && <span className="text-violet-300 ms-2">{t("folder.enterHint")}</span>}
                  </div>
                </div>
              )}

              {view === "home" && (
                <div className="flex-1 min-w-0 overflow-auto p-6">
                  {/* Drop zone */}
                  <div className={`rounded-3xl border-2 border-dashed transition ${drag ? "border-violet-400 bg-violet-500/10" : "border-white/15 bg-white/[.03]"} p-10 text-center`}>
                    <div className="w-16 h-16 mx-auto rounded-2xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center"><Upload className="w-8 h-8 text-violet-300" /></div>
                    <p className="text-white font-bold text-lg mt-4">{t("home.drop")}</p>
                    <p className="text-zinc-400 text-sm mt-1">{t("home.dropSub")}</p>
                    <div className="flex justify-center gap-3 mt-5">
                      <button onClick={openFileDialog} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm">{t("nav.openFile")}</button>
                      <button onClick={openFolderDialog} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold">{t("nav.openFolder")}</button>
                    </div>
                  </div>

                  {/* Quick access tiles */}
                  <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">{t("side.quick")}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {specials.map((sp) => (
                      <button key={sp.path} onClick={() => openPath(sp.path)} className="flex items-center gap-3 p-3 rounded-2xl bg-white/[.04] hover:bg-white/10 border border-white/10 transition text-start">
                        <HardDrive className="w-5 h-5 text-violet-400" />
                        <span className="text-sm text-zinc-200 truncate" dir="ltr">{sp.name}</span>
                      </button>
                    ))}
                  </div>

                  {/* Recent files */}
                  <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">{t("side.recents")}</p>
                  {recents.length === 0 ? (
                    <p className="text-zinc-600 text-sm">{t("home.noRecents")}</p>
                  ) : shownRecents.length === 0 ? (
                    <p className="text-zinc-600 text-sm">{t("home.noMatch")}</p>
                  ) : (
                    <div className="space-y-1">
                      {shownRecents.map((p) => {
                        const base = p.split(/[\\/]/).pop() || p;
                        return (
                          <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-start transition">
                            <Clock3 className="w-4 h-4 text-zinc-500 shrink-0" />
                            <span className="text-sm text-zinc-200 truncate" dir="ltr">{base}</span>
                            <span className="ms-auto text-[11px] text-zinc-600 truncate max-w-[40%]" dir="ltr">{p}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </main>
          </>
        )}
      </div>

      {/* Focus-mode exit button */}
      {focusMode && (
        <button onClick={toggleFocus} title={t("nav.focus")}
          className="fixed top-3 start-3 z-50 p-2.5 rounded-xl bg-zinc-900/85 border border-white/15 text-white backdrop-blur hover:bg-zinc-800 transition">
          <X className="w-4 h-4" />
        </button>
      )}

      {/* Drag overlay */}
      {drag && (
        <div className="fixed inset-0 z-50 bg-violet-600/20 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="text-white font-black text-2xl flex items-center gap-3"><Upload className="w-8 h-8" /> {t("drag.overlay")}</div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 end-6 z-50 flex items-center gap-3 rounded-xl bg-zinc-900/90 backdrop-blur-2xl border border-white/15 shadow-2xl px-4 py-3 max-w-md">
          <FileWarning className="w-4 h-4 text-amber-400 shrink-0" />
          <p className="text-xs text-white font-semibold">{toast}</p>
        </div>
      )}
    </div>
  );
}
