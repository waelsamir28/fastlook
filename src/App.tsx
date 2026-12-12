import { useCallback, useEffect, useRef, useState } from "react";
import {
  Zap, Search, Folder, HardDrive, Clock3, ExternalLink, FolderOpen, Home, ChevronRight,
  Upload, ArrowUp, FileWarning, Star, Copy, ArrowRight, List, LayoutGrid, ArrowDownUp,
  Settings, RefreshCw, ShieldCheck, X, Image as ImageIcon, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import {
  FileGlyph, CodeViewer, ImageViewer, PdfViewer, MediaViewer, ArchiveViewer,
  OfficeViewer, FallbackViewer, VirtualList,
} from "./components/Viewers";
import SettingsScreen from "./components/SettingsScreen";
import {
  fastlockUrl, formatBytes, formatDate, typeOfFile, TYPE_LABEL,
  type FileInfo, type VFile, type FileType, type OfficeData,
} from "./data";
import { t, getLang } from "./i18n";
import { applyPrefs, cachedPrefs, type Prefs } from "./theme";

declare global {
  interface Window {
    fastlock: {
      openFile: () => Promise<string | null>;
      openDirectory: () => Promise<string | null>;
      stat: (p: string) => Promise<FileInfo>;
      readText: (p: string) => Promise<string>;
      readDir: (p: string) => Promise<FileInfo[]>;
      saveText: (defaultName: string, content: string) => Promise<string | null>;
      thumb: (p: string) => Promise<string | null>;
      getPathForFile: (file: File) => string;
      archiveEntries: (p: string) => Promise<{ name: string; size: number }[]>;
      extractArchiveEntry: (p: string, entry: string) => Promise<string>;
      extractArchiveEntries: (p: string, names: string[]) => Promise<{ canceled?: boolean; done: number; failed: string[]; dest?: string }>;
      checkArchiveIntegrity: (p: string) => Promise<{ total: number; ok: number; failed: { name: string; error: string }[]; skipped: number; single?: boolean }>;
      parseOffice: (p: string) => Promise<OfficeData | null>;
      openDefault: (p: string) => Promise<void>;
      showInFolder: (p: string) => Promise<void>;
      openDefaultApps: () => Promise<boolean>;
      specialDirs: () => Promise<{ name: string; path: string }[]>;
      addRecent: (p: string) => Promise<boolean>;
      listRecents: () => Promise<string[]>;
      clearRecents: () => Promise<boolean>;
      showFloating: (p: string) => Promise<boolean>;
      closeFloating: () => Promise<boolean>;
      floatPin: (on: boolean) => Promise<boolean>;
      floatOpacity: (v: number) => Promise<number>;
      floatNavigate: (currentPath: string, dir: "prev" | "next") => Promise<{ path: string; siblings: string[] } | null>;
      onFloatOpen: (cb: (payload: { path: string; siblings: string[] }) => void) => void;
      settingsGet: () => Promise<Prefs>;
      settingsSet: (patch: Partial<Prefs>) => Promise<Prefs & { error?: string }>;
      settingsExport: () => Promise<string | null>;
      settingsImport: () => Promise<Prefs | { error: string } | null>;
      settingsReset: () => Promise<Prefs>;
      logTail: (n?: number) => Promise<string[]>;
      capturePreview: (which?: string) => Promise<boolean>;
      notify: (title: string, body: string) => Promise<boolean>;
      contextMenu: {
        set: (enable: boolean) => Promise<{ ok: boolean; enabled?: boolean; error?: string }>;
        status: () => Promise<boolean>;
      };
      checkUpdates: () => Promise<{ status: string; version?: string; message?: string }>;
      onOpenPath: (cb: (p: string) => void) => void;
      onOpenSettings: (cb: () => void) => void;
      onSettingsChanged: (cb: (s: Prefs) => void) => void;
    };
  }
}

type View = "home" | "folder" | "preview" | "settings";
type BackTarget = { kind: "home" } | { kind: "folder"; path: string } | { kind: "file"; path: string } | null;
type Pin = { path: string; name: string; ext: string; type: FileType };
type SortKey = "name" | "size" | "date";

function parentOf(p: string): string {
  const segs = p.split(/[\\/]+/).filter(Boolean);
  if (segs.length <= 1) return "";
  const up = segs.slice(0, -1);
  return up[0].endsWith(":") ? up[0] + "\\" + up.slice(1).join("\\") : up.join("\\");
}

function crumbsOf(p: string): { name: string; path: string }[] {
  const segs = p.split(/[\\/]+/).filter(Boolean);
  return segs.map((s, i) => {
    let path: string;
    if (i === 0) path = s.endsWith(":") ? s + "\\" : s;
    else path = crumbsOf(p)[i - 1].path.replace(/\\$/, "") + "\\" + s;
    return { name: s, path };
  });
}

const FILTERS: { id: string; labelKey: string; types: FileType[] }[] = [
  { id: "all", labelKey: "all", types: [] },
  { id: "image", labelKey: "images", types: ["image", "design"] },
  { id: "pdf", labelKey: "pdfs", types: ["pdf"] },
  { id: "video", labelKey: "videos", types: ["video"] },
  { id: "audio", labelKey: "audio", types: ["audio"] },
  { id: "archive", labelKey: "archives", types: ["archive"] },
  { id: "text", labelKey: "texts", types: ["text", "code"] },
  { id: "office", labelKey: "office", types: ["office"] },
];

/** Cached thumbnail for the folder grid (item: thumb cache). */
function Thumb({ path }: { path: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    window.fastlock.thumb(path).then((d) => { if (alive) setSrc(d); }).catch(() => {});
    return () => { alive = false; };
  }, [path]);
  if (!src) return <div className="w-full h-16 rounded-lg bg-sky-500/15 animate-pulse" />;
  return <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />;
}

export default function App() {
  const fl = window.fastlock;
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

  const [folderMode, setFolderMode] = useState<"grid" | "list">("grid");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [activeIdx, setActiveIdx] = useState(-1);
  const [textSize, setTextSize] = useState(13);
  const [pins, setPins] = useState<Pin[]>(() => {
    try { return JSON.parse(localStorage.getItem("fastlock.pins") || "[]"); } catch { return []; }
  });
  const [backTarget, setBackTarget] = useState<BackTarget>(null);
  const [ctxOn, setCtxOn] = useState(false);
  const [prefs, setPrefsState] = useState<Prefs>(() => cachedPrefs());
  const [, setLangVersion] = useState(0);
  const restoredRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef<View>("home");
  viewRef.current = view;

  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const refreshRecents = useCallback(async () => {
    try { setRecents(await fl.listRecents()); } catch { /* ignore */ }
  }, []);

  /** Persist settings (main process) + apply theme/lang locally. */
  const setPrefs = useCallback(async (patch: Partial<Prefs>) => {
    try {
      const next = await fl.settingsSet(patch);
      if ((next as any).error) { showToast(t("importFailed")); return; }
      applyPrefs(next);
      setPrefsState(next);
      setLangVersion((v) => v + 1);
    } catch (e: any) {
      showToast("⚠ " + (e?.message || e));
    }
  }, [fl, showToast]);

  const openPath = useCallback(
    async (p: string, opts?: { recent?: boolean }) => {
      if (!p) return;
      const prev = { view, folderPath, current };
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
          setBackTarget(
            prev.view === "home" ? { kind: "home" }
            : prev.view === "folder" && prev.folderPath ? { kind: "folder", path: prev.folderPath }
            : prev.view === "preview" && prev.current ? { kind: "file", path: prev.current.id }
            : prev.view === "settings" ? { kind: "home" }
            : { kind: "home" }
          );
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
          setBackTarget(
            prev.view === "folder" && prev.folderPath ? { kind: "folder", path: prev.folderPath }
            : prev.view === "preview" && prev.current ? { kind: "file", path: prev.current.id }
            : prev.view === "settings" ? { kind: "home" }
            : { kind: "home" }
          );
          try { localStorage.setItem("fastlock.lastFile", p); } catch { /* ignore */ }
          if (info.sizeBytes > 200 * 1024 * 1024) {
            fl.notify("ALG-FASTLOCK", `${info.name} — ${formatBytes(info.sizeBytes)}`);
          }
        }
        if (opts?.recent !== false) {
          await fl.addRecent(p);
          await refreshRecents();
        }
      } catch (e: any) {
        showToast(t("openFailed") + " " + (e?.message || e));
      } finally {
        setLoading(false);
      }
    },
    [showToast, refreshRecents, view, folderPath, current, fl]
  );

  const goBack = useCallback(() => {
    if (view === "home") return;
    if (!backTarget || backTarget.kind === "home") {
      setView("home");
      setFolderPath(null);
      setCurrent(null);
    } else {
      openPath(backTarget.path, { recent: false });
    }
  }, [view, backTarget, openPath]);

  // item 17 — restore the last previewed file shortly after startup
  useEffect(() => {
    const tmo = setTimeout(async () => {
      if (restoredRef.current || viewRef.current !== "home") return;
      restoredRef.current = true;
      try {
        const last = localStorage.getItem("fastlock.lastFile");
        if (!last) return;
        const info = await fl.stat(last);
        if (info && !info.isDir) {
          await openPath(last, { recent: false });
          showToast(t("restored"));
        }
      } catch { /* file gone — ignore */ }
    }, 900);
    return () => clearTimeout(tmo);
  }, [openPath, showToast, fl]);

  useEffect(() => {
    fl.specialDirs().then(setSpecials).catch(() => {});
    refreshRecents();
    fl.onOpenPath((p) => openPath(p));
    fl.contextMenu.status().then(setCtxOn).catch(() => {});
    fl.onOpenSettings(() => setView("settings"));
    fl.onSettingsChanged((s) => { applyPrefs(s); setPrefsState(s); setLangVersion((v) => v + 1); });
    // refresh prefs from main (source of truth)
    fl.settingsGet().then((s) => { setPrefsState(s); applyPrefs(s); }).catch(() => {});
  }, [openPath, refreshRecents, fl]);

  const openFileDialog = async () => {
    const p = await fl.openFile();
    if (p) openPath(p);
  };
  const openFolderDialog = async () => {
    const p = await fl.openDirectory();
    if (p) openPath(p);
  };

  const previewArchiveEntry = useCallback(async (entryName: string) => {
    if (!current) return;
    try {
      setLoading(true);
      const tmp = await fl.extractArchiveEntry(current.id, entryName);
      const archivePath = current.id;
      await openPath(tmp, { recent: false });
      setBackTarget({ kind: "file", path: archivePath });
    } catch (e: any) {
      showToast(t("openFailed") + " " + (e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [current, openPath, showToast, fl]);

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

  // item 18 — global keyboard shortcuts (Space = floating preview)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inInput = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (e.key === "Escape") {
        if (inInput) { (el as HTMLInputElement).blur(); return; }
        goBack();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "o" && !e.shiftKey) { e.preventDefault(); openFileDialog(); return; }
        if ((e.key === "O" && e.shiftKey) || e.key === "e") { e.preventDefault(); openFolderDialog(); return; }
        if (e.key === "f") { e.preventDefault(); searchRef.current?.focus(); return; }
        if (e.key === "=" || e.key === "+") { e.preventDefault(); setTextSize((s) => Math.min(30, s + 1)); return; }
        if (e.key === "-") { e.preventDefault(); setTextSize((s) => Math.max(9, s - 1)); return; }
        if (e.key === "b") { e.preventDefault(); setPrefs({ focusMode: !(prefs.focusMode) }); return; }
        return;
      }
      if (inInput) return;
      // SPACE — quick floating preview (the "مسطرة" shortcut)
      if (e.key === " " || e.code === "Space") {
        if (openFloatingActive()) e.preventDefault();
        return;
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
    const p = fl.getPathForFile(f);
    if (p) openPath(p);
  };

  // item 15 — filter + search + sort pipeline (folders always stay visible)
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

  /** Space bar → floating preview of the active/selected file (in-app). */
  const openFloatingActive = useCallback(() => {
    if (view === "preview" && current) { fl.showFloating(current.id); return true; }
    if (view === "folder" && activeIdx >= 0 && filtered[activeIdx] && !filtered[activeIdx].isDir) {
      fl.showFloating(filtered[activeIdx].path);
      return true;
    }
    return false;
  }, [view, current, activeIdx, filtered, fl]);

  // item 16 — pins
  const persistPins = (next: Pin[]) => {
    setPins(next);
    try { localStorage.setItem("fastlock.pins", JSON.stringify(next)); } catch { /* ignore */ }
  };
  const pinned = !!current && pins.some((x) => x.path === current.id);
  const togglePin = () => {
    if (!current) return;
    if (pinned) persistPins(pins.filter((x) => x.path !== current.id));
    else persistPins([...pins, { path: current.id, name: current.name, ext: current.ext, type: current.type }]);
    showToast(pinned ? t("unpinnedDone") : t("pinnedDone"));
  };

  // settings actions
  const toggleContextMenu = async () => {
    const next = !ctxOn;
    const r = await fl.contextMenu.set(next);
    if (r.ok) { setCtxOn(next); showToast(next ? t("ctxAdded") : t("ctxRemoved")); }
    else showToast(r.error || t("ctxFailed"));
  };
  const resetDefaults = async () => {
    await fl.openDefaultApps();
    showToast(t("resetHint"));
  };
  const checkUpdates = async () => {
    showToast(t("checkingUpdates"));
    const r = await fl.checkUpdates();
    if (r.status === "latest") showToast(`${t("upToDate")} (${r.version})`);
    else if (r.status === "dev") showToast(t("devMode"));
    else if (r.status === "downloaded") showToast(`${t("updateDownloaded")} ${r.version}`);
    else if (r.status === "later") showToast(t("updateLater"));
    else if (r.status === "installing") { /* restarting */ }
    else showToast(t("updateFailed"));
  };

  const renderViewer = () => {
    if (!current) return null;
    switch (current.type) {
      case "image": return <ImageViewer file={current} />;
      case "pdf": return <PdfViewer file={current} />;
      case "video": case "audio": return <MediaViewer file={current} />;
      case "archive": return <ArchiveViewer file={current} onPreviewEntry={previewArchiveEntry} toast={showToast} notify={(tt, bb) => fl.notify(tt, bb)} />;
      case "code": case "text": return <CodeViewer file={current} fontSize={textSize} setFontSize={setTextSize} />;
      case "office": return current.office ? <OfficeViewer file={current} /> : <FallbackViewer file={current} />;
      default: return <FallbackViewer file={current} />;
    }
  };

  const sidebarHidden = !!prefs.focusMode;

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#0b1220] text-zinc-100"
      style={{ fontFamily: "Cairo, sans-serif" }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
      dir={getLang() === "ar" ? "rtl" : "ltr"}
    >
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-2.5 bg-zinc-900/80 border-b border-white/10 backdrop-blur-xl shrink-0">
        <button onClick={() => setView("home")} className="flex items-center gap-2 group">
          <span className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40 group-hover:scale-105 transition"><Zap className="w-5 h-5 text-white" /></span>
          <div className="text-left leading-tight">
            <p className="font-black text-sm text-white">ALG-FASTLOCK</p>
            <p className="text-[10px] text-zinc-400">{t("tagline")}</p>
          </div>
        </button>

        {view !== "home" && (
          <button onClick={goBack} title={t("back") + " (Esc)"} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition">
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        <button onClick={openFileDialog} className="ml-1 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold shadow-lg shadow-violet-600/30 transition">
          <FolderOpen className="w-4 h-4" /> {t("openFile")}
        </button>
        <button onClick={openFolderDialog} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
          <Folder className="w-4 h-4" /> {t("openFolder")}
        </button>
        <button onClick={() => setView("settings")} title={t("settings")}
          className={`p-2 rounded-xl transition ${view === "settings" ? "bg-violet-600 text-white" : "bg-white/10 hover:bg-white/15 text-white"}`}>
          <Settings className="w-4 h-4" />
        </button>

        <div className="ml-auto flex items-center gap-2 bg-white/10 border border-white/10 rounded-xl px-3 py-2 w-64">
          <Search className="w-4 h-4 text-zinc-400" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(-1); }}
            placeholder={folderPath ? t("searchHere") : t("searchRecents")}
            className="bg-transparent outline-none text-sm text-white placeholder:text-zinc-500 w-full"
          />
        </div>
      </div>

      {loading && <div className="h-0.5 bg-violet-500 animate-pulse" />}

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        {!sidebarHidden && (
          <aside className="w-64 shrink-0 bg-zinc-900/50 border-l border-white/10 p-3 overflow-auto">
            <p className="px-2 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("quickPlaces")}</p>
            {specials.map((s) => (
              <button key={s.path} onClick={() => openPath(s.path)} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 text-zinc-200 text-sm transition">
                <HardDrive className="w-4 h-4 text-violet-400 shrink-0" />
                <span className="truncate" dir="ltr">{s.name}</span>
              </button>
            ))}

            {pins.length > 0 && (
              <>
                <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("pinned")}</p>
                {pins.map((pin) => (
                  <div key={pin.path} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 transition">
                    <button onClick={() => openPath(pin.path)} className="flex items-center gap-2.5 flex-1 min-w-0 text-right">
                      <Star className="w-3.5 h-3.5 text-amber-400 shrink-0 fill-amber-400" />
                      <span className="truncate text-[12px] text-zinc-300" dir="ltr">{pin.name}</span>
                    </button>
                    <button onClick={() => persistPins(pins.filter((x) => x.path !== pin.path))}
                      className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition" title={t("unpin")}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </>
            )}

            <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">{t("recents")}</p>
            {recents.length === 0 && <p className="px-2 text-zinc-600 text-xs">{t("noRecents")}</p>}
            {recents.map((p) => {
              const base = p.split(/[\\/]/).pop() || p;
              return (
                <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 text-right transition">
                  <Clock3 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span className="truncate text-[12px] text-zinc-300" dir="ltr">{base}</span>
                </button>
              );
            })}

            {/* Settings section */}
            <div className="mt-5 pt-4 border-t border-white/10">
              <p className="px-2 pb-2 text-zinc-400 font-bold text-[10px] flex items-center gap-1.5"><Settings className="w-3 h-3" /> {t("settings")}</p>
              <button onClick={toggleContextMenu} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
                <ShieldCheck className={`w-4 h-4 shrink-0 ${ctxOn ? "text-emerald-400" : "text-zinc-500"}`} />
                <span className="text-[12px] text-zinc-300">{t("contextMenu")}</span>
                <span className={`mr-auto w-8 h-4 rounded-full relative transition ${ctxOn ? "bg-emerald-500" : "bg-zinc-600"}`}>
                  <span className="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all" style={{ right: ctxOn ? "18px" : "2px" }} />
                </span>
              </button>
              <button onClick={resetDefaults} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
                <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
                <span className="text-[12px] text-zinc-300">{t("resetDefaults")}</span>
              </button>
              <button onClick={checkUpdates} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
                <RefreshCw className="w-4 h-4 text-zinc-500 shrink-0" />
                <span className="text-[12px] text-zinc-300">{t("checkUpdates")}</span>
              </button>
              <button onClick={() => setView("settings")} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
                <Settings className="w-4 h-4 text-zinc-500 shrink-0" />
                <span className="text-[12px] text-zinc-300">{t("settingsTitle")}</span>
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 text-[10px] text-zinc-600 leading-relaxed">
              <p>• {t("hintCtrlO")}</p>
              <p>• {t("hintCtrlF")}</p>
              <p>• {t("hintArrows")}</p>
              <p>• {t("hintFont")}</p>
              <p>• {t("hintTray")}</p>
            </div>
          </aside>
        )}

        {/* Main */}
        <main className="flex-1 min-w-0 flex">
          {view === "settings" && (
            <SettingsScreen prefs={prefs} setPrefs={setPrefs} onToast={showToast} onClose={() => setView("home")} />
          )}

          {view === "preview" && current && (
            <>
              <div className="flex-1 min-w-0">{renderViewer()}</div>
              <div className="w-80 shrink-0 border-r border-white/10 bg-zinc-900/60 p-4 overflow-auto">
                <FileGlyph type={current.type} ext={current.ext} size="lg" />
                <p className="text-white font-bold break-all mt-3 text-sm" dir="ltr">{current.name}</p>
                <p className="text-zinc-400 text-xs mt-1">{TYPE_LABEL[current.type]}</p>
                <dl className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-zinc-500">{t("size")}</dt><dd className="text-zinc-200 mono" dir="ltr">{current.size}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-zinc-500">{t("modified")}</dt><dd className="text-zinc-200" dir="ltr">{current.modified}</dd></div>
                </dl>
                <p className="mt-3 text-[11px] text-zinc-500 break-all leading-relaxed" dir="ltr">{current.id}</p>
                <div className="mt-4 space-y-2">
                  <button onClick={() => fl.openDefault(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm transition"><ExternalLink className="w-4 h-4" /> {t("openDefault")}</button>
                  <button onClick={() => fl.showFloating(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
                    <ImageIcon className="w-4 h-4" /> {t("floatPreview")} <span className="text-[10px] opacity-60">Space</span>
                  </button>
                  <div className="flex gap-2">
                    <button onClick={togglePin} className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm transition ${pinned ? "bg-amber-500/20 border border-amber-400/40 text-amber-300" : "bg-white/10 hover:bg-white/15 text-white"}`}>
                      <Star className={`w-4 h-4 ${pinned ? "fill-amber-300" : ""}`} /> {pinned ? t("pinnedLabel") : t("pin")}
                    </button>
                    <button onClick={() => { navigator.clipboard.writeText(current.id).then(() => showToast(t("copied"))).catch(() => showToast(t("copyFailed"))); }}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition">
                      <Copy className="w-4 h-4" /> {t("copyPath")}
                    </button>
                  </div>
                  <button onClick={async () => { const ok = await fl.capturePreview("main"); showToast(ok ? t("captured") : t("captureFailed")); }}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm transition">
                    <ImageIcon className="w-4 h-4" /> {t("copyAsImage")}
                  </button>
                  <button onClick={() => fl.showInFolder(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition"><Folder className="w-4 h-4" /> {t("showInFolder")}</button>
                  {parentOf(current.id) && (
                    <button onClick={() => openPath(parentOf(current.id))} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm transition"><ArrowUp className="w-4 h-4" /> {t("parentFolder")}</button>
                  )}
                </div>
              </div>
            </>
          )}

          {view === "folder" && folderPath && (
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="flex items-center gap-1 px-4 py-2 bg-white/5 border-b border-white/10 text-sm overflow-x-auto whitespace-nowrap shrink-0">
                <button onClick={() => setView("home")} className="text-zinc-400 hover:text-white"><Home className="w-4 h-4 inline" /></button>
                {crumbsOf(folderPath).map((c, i) => (
                  <span key={c.path} className="flex items-center gap-1">
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
                    <button onClick={() => openPath(c.path)} className={i === crumbsOf(folderPath).length - 1 ? "text-white font-bold" : "text-zinc-400 hover:text-white"} dir="ltr">{c.name}</button>
                  </span>
                ))}
                <div className="mr-auto flex items-center gap-1.5">
                  <button onClick={() => setFolderMode("grid")} title={t("gridMode")} className={`p-1.5 rounded-lg transition ${folderMode === "grid" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><LayoutGrid className="w-4 h-4" /></button>
                  <button onClick={() => setFolderMode("list")} title={t("listMode")} className={`p-1.5 rounded-lg transition ${folderMode === "list" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><List className="w-4 h-4" /></button>
                  <button onClick={() => setPrefs({ focusMode: !prefs.focusMode })} title={t("focusMode")} className="p-1.5 rounded-lg text-zinc-400 hover:bg-white/10 transition">
                    {sidebarHidden ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
                  </button>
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
                <div className="mr-auto flex items-center gap-1">
                  {([["name", "sortName"], ["size", "sortSize"], ["date", "sortDate"]] as [SortKey, string][]).map(([k, key]) => (
                    <button key={k} onClick={() => setSort((s) => s.key === k ? { key: k, dir: s.dir === 1 ? -1 : 1 } : { key: k, dir: 1 })}
                      className={`px-2 py-1 rounded-lg text-[11px] transition ${sort.key === k ? "bg-white/15 text-white font-bold" : "text-zinc-500 hover:text-zinc-300"}`}>
                      {t(key)}{sort.key === k ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                  ))}
                  <ArrowDownUp className="w-3.5 h-3.5 text-zinc-600" />
                </div>
              </div>

              <div className="flex-1 min-h-0">
                {filtered.length === 0 ? (
                  <p className="text-zinc-600 text-sm mt-8 text-center">{t("noMatch")}</p>
                ) : folderMode === "grid" ? (
                  <div className="h-full overflow-auto p-4">
                    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                      {filtered.map((c, i) => {
                        const ft: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                        const isImg = ft === "image";
                        return (
                          <button key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                            className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition text-center ${i === activeIdx ? "bg-violet-600/20 border-violet-400/50" : "border-transparent hover:bg-white/5 hover:border-white/10"}`}
                            style={{ contentVisibility: "auto", containIntrinsicSize: "110px" }}>
                            {isImg ? (
                              <div className="w-full h-16 rounded-lg overflow-hidden bg-sky-500/20 flex items-center justify-center">
                                <Thumb path={c.path} />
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
                    emptyText={t("noMatch")}
                    renderRow={(c, i) => {
                      const ft: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                      return (
                        <div key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                          className={`h-10 flex items-center gap-3 px-4 mx-1 rounded-lg cursor-pointer ${i === activeIdx ? "bg-violet-600/30 border border-violet-400/40" : "hover:bg-white/5 border border-transparent"}`}>
                          <FileGlyph type={ft} ext={c.ext} size="sm" />
                          <span className="text-sm text-zinc-200 truncate flex-1" dir="ltr">{c.name}</span>
                          <span className="text-[11px] text-zinc-500 w-24 shrink-0">{TYPE_LABEL[ft]}</span>
                          <span className="text-[11px] text-zinc-500 mono w-20 text-right shrink-0">{c.isDir ? "—" : formatBytes(c.sizeBytes)}</span>
                          <span className="text-[11px] text-zinc-600 w-32 text-right shrink-0 hidden lg:block" dir="ltr">{c.isDir ? "" : formatDate(c.modified)}</span>
                        </div>
                      );
                    }}
                  />
                )}
              </div>
              <div className="px-4 py-1.5 bg-white/5 border-t border-white/10 text-[11px] text-zinc-500">
                {filtered.length} {t("shownOf")} {children.length}
                {activeIdx >= 0 && filtered[activeIdx] && <span className="text-violet-300 mr-2">{t("pressEnter")}</span>}
              </div>
            </div>
          )}

          {view === "home" && (
            <div className="flex-1 min-w-0 overflow-auto p-6">
              <div className={`rounded-3xl border-2 border-dashed transition ${drag ? "border-violet-400 bg-violet-500/10" : "border-white/15 bg-white/[.03]"} p-10 text-center`}>
                <div className="w-16 h-16 mx-auto rounded-2xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center"><Upload className="w-8 h-8 text-violet-300" /></div>
                <p className="text-white font-bold text-lg mt-4">{t("dropTitle")}</p>
                <p className="text-zinc-400 text-sm mt-1">{t("dropSub")}</p>
                <div className="flex justify-center gap-3 mt-5">
                  <button onClick={openFileDialog} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm">{t("openFile")}</button>
                  <button onClick={openFolderDialog} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold">{t("openFolder")}</button>
                </div>
              </div>

              <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">{t("quickPlaces")}</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {specials.map((s) => (
                  <button key={s.path} onClick={() => openPath(s.path)} className="flex items-center gap-3 p-3 rounded-2xl bg-white/[.04] hover:bg-white/10 border border-white/10 transition text-right">
                    <HardDrive className="w-5 h-5 text-violet-400" />
                    <span className="text-sm text-zinc-200 truncate" dir="ltr">{s.name}</span>
                  </button>
                ))}
              </div>

              <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">{t("recents")}</p>
              {recents.length === 0 ? (
                <p className="text-zinc-600 text-sm">{t("noFilesYet")}</p>
              ) : (
                <div className="space-y-1">
                  {recents.map((p) => {
                    const base = p.split(/[\\/]/).pop() || p;
                    return (
                      <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 text-right transition">
                        <Clock3 className="w-4 h-4 text-zinc-500 shrink-0" />
                        <span className="text-sm text-zinc-200 truncate" dir="ltr">{base}</span>
                        <span className="ml-auto text-[11px] text-zinc-600 truncate max-w-[40%]" dir="ltr">{p}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Drag overlay */}
      {drag && (
        <div className="fixed inset-0 z-50 bg-violet-600/20 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="text-white font-black text-2xl flex items-center gap-3"><Upload className="w-8 h-8" /> {t("dropTitle")}</div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-zinc-900/90 backdrop-blur-2xl border border-white/15 shadow-2xl px-4 py-3 max-w-md">
          <FileWarning className="w-4 h-4 text-amber-400 shrink-0" />
          <p className="text-xs text-white font-semibold">{toast}</p>
        </div>
      )}
    </div>
  );
}
