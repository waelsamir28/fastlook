import { useCallback, useEffect, useRef, useState } from "react";
import {
  Zap, Search, Folder, HardDrive, Clock3, ExternalLink, FolderOpen, Home, ChevronRight,
  Upload, ArrowUp, FileWarning, Star, Copy, ArrowRight, List, LayoutGrid, ArrowDownUp,
  Settings, RefreshCw, ShieldCheck, X,
} from "lucide-react";
import {
  FileGlyph, CodeViewer, ImageViewer, PdfViewer, MediaViewer, ArchiveViewer,
  OfficeViewer, FallbackViewer, VirtualList,
} from "./components/Viewers";
import {
  fastlockUrl, formatBytes, formatDate, typeOfFile, TYPE_LABEL,
  type FileInfo, type VFile, type FileType, type OfficeData,
} from "./data";
import { crumbsOf, parentOf } from "./navigation";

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
    };
  }
}

type View = "home" | "folder" | "preview";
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
  };
}

const FILTERS: { id: string; label: string; types: FileType[] }[] = [
  { id: "all", label: "الكل", types: [] },
  { id: "image", label: "صور", types: ["image", "design"] },
  { id: "pdf", label: "PDF", types: ["pdf"] },
  { id: "video", label: "فيديو", types: ["video"] },
  { id: "audio", label: "صوت", types: ["audio"] },
  { id: "archive", label: "أرشيف", types: ["archive"] },
  { id: "text", label: "نصوص وكود", types: ["text", "code"] },
  { id: "office", label: "Office", types: ["office"] },
];

export default function App() {
  const fl: Window["fastlock"] = window.fastlock ?? browserBridge();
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

  // item 1: grid (with thumbnails) / list (virtualized) folder modes
  const [folderMode, setFolderMode] = useState<"grid" | "list">("grid");
  // item 15: type filter + sort
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  // item 18: keyboard active row + reading font size
  const [activeIdx, setActiveIdx] = useState(-1);
  const [textSize, setTextSize] = useState(13);
  // item 16: pinned favorites (localStorage)
  const [pins, setPins] = useState<Pin[]>(() => {
    try { return JSON.parse(localStorage.getItem("fastlock.pins") || "[]"); } catch { return []; }
  });
  // item 17: session restore + navigation back stack (a real stack — a single
  // "previous target" gets overwritten on every back and ping-pongs forever)
  const historyRef = useRef<BackTarget[]>([]);
  const [ctxOn, setCtxOn] = useState(false);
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
            fl.notify("تم فتح ملف كبير", `${info.name} — ${formatBytes(info.sizeBytes)}`);
          }
        }
        if (opts?.recent !== false) {
          await fl.addRecent(p);
          await refreshRecents();
        }
      } catch (e: any) {
        showToast("تعذّر فتح: " + (e?.message || e));
      } finally {
        setLoading(false);
      }
    },
    [showToast, refreshRecents, view, folderPath, current]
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

  const goBack = useCallback(() => {
    if (view === "home") return;
    const prev = historyRef.current.pop();
    if (!prev || prev.kind === "home") {
      goHome();
    } else {
      void openPath(prev.path, { recent: false, back: true });
    }
  }, [view, goHome, openPath]);

  // item 17 — restore the last previewed file shortly after startup
  useEffect(() => {
    const t = setTimeout(async () => {
      if (restoredRef.current || viewRef.current !== "home") return;
      restoredRef.current = true;
      try {
        const last = localStorage.getItem("fastlock.lastFile");
        if (!last) return;
        const info = await fl.stat(last);
        if (info && !info.isDir) {
          await openPathRef.current(last, { recent: false, back: true });
          showToast("تم استئناف آخر ملف معاينة");
        }
      } catch { /* file gone — ignore */ }
    }, 900);
    return () => clearTimeout(t);
  }, [fl, showToast]);

  useEffect(() => {
    fl.specialDirs().then(setSpecials).catch(() => {});
    refreshRecents();
    fl.contextMenu.status().then(setCtxOn).catch(() => {});
  }, [fl, refreshRecents]);

  // Subscribe exactly once; the preload returns an unsubscribe function.
  useEffect(() => fl.onOpenPath((p) => { void openPathRef.current(p); }), []);

  const openFileDialog = async () => {
    const p = await fl.openFile();
    if (p) openPath(p);
  };
  const openFolderDialog = async () => {
    const p = await fl.openDirectory();
    if (p) openPath(p);
  };

  // item 2 — preview a file that lives inside an archive (extract to temp)
  const previewArchiveEntry = useCallback(async (entryName: string) => {
    if (!current) return;
    try {
      setLoading(true);
      const tmp = await fl.extractArchiveEntry(current.id, entryName);
      await openPath(tmp, { recent: false });
    } catch (e: any) {
      showToast("تعذّر فتح العنصر: " + (e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [current, openPath, showToast]);

  // item 18 — arrow-key sibling navigation inside the preview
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
  }, [current, openPath]);

  // item 18 — global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inInput = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "Escape") {
        if (inInput) { (t as HTMLInputElement).blur(); return; }
        goBack();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "o" && !e.shiftKey) { e.preventDefault(); openFileDialog(); return; }
        if ((e.key === "O" && e.shiftKey) || e.key === "e") { e.preventDefault(); openFolderDialog(); return; }
        if (e.key === "f") { e.preventDefault(); searchRef.current?.focus(); return; }
        if (e.key === "=" || e.key === "+") { e.preventDefault(); setTextSize((s) => Math.min(30, s + 1)); return; }
        if (e.key === "-") { e.preventDefault(); setTextSize((s) => Math.max(9, s - 1)); return; }
        return;
      }
      if (inInput) return;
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
    showToast(pinned ? "تمت إزالة التثبيت" : "تم تثبيت الملف");
  };

  // item 10/12/19 — settings actions
  const toggleContextMenu = async () => {
    const next = !ctxOn;
    const r = await fl.contextMenu.set(next);
    if (r.ok) { setCtxOn(next); showToast(next ? "تمت إضافة «معاينة بـ ALG-FASTLOCK» لقائمة السياق" : "تم إزالة قائمة السياق"); }
    else showToast(r.error || "تعذّر تحديث قائمة السياق");
  };
  const resetDefaults = async () => {
    await fl.openDefaultApps();
    showToast("افتح إعدادات ويندوز «التطبيقات الافتراضية» وأعد تعيين ارتباطات ALG-FASTLOCK");
  };
  const checkUpdates = async () => {
    showToast("جارٍ فحص التحديثات...");
    const r = await fl.checkUpdates();
    if (r.status === "latest") showToast(`أنت على أحدث إصدار (${r.version})`);
    else if (r.status === "dev") showToast("وضع التطوير — لا توجد تحديثات هنا");
    else if (r.status === "downloaded") showToast(`تم تنزيل التحديث ${r.version} — أعد التشغيل لتطبيقه`);
    else if (r.status === "later") showToast("تم تأجيل التحديث");
    else if (r.status === "installing") { /* restarting */ }
    else showToast("تعذّر الفحص — تحقق من الاتصال بالإنترنت");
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

  const renderViewer = () => {
    if (!current) return null;
    switch (current.type) {
      case "image": return <ImageViewer file={current} />;
      case "pdf": return <PdfViewer file={current} />;
      case "video": case "audio": return <MediaViewer file={current} />;
      case "archive": return <ArchiveViewer file={current} onPreviewEntry={previewArchiveEntry} toast={showToast} notify={(t, b) => fl.notify(t, b)} />;
      case "code": case "text": return <CodeViewer file={current} fontSize={textSize} setFontSize={setTextSize} />;
      case "office": return current.office ? <OfficeViewer file={current} /> : <FallbackViewer file={current} />;
      default: return <FallbackViewer file={current} />;
    }
  };

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[#0b1220] text-zinc-100"
      style={{ fontFamily: "Cairo, sans-serif" }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 py-2.5 bg-zinc-900/80 border-b border-white/10 backdrop-blur-xl shrink-0">
        <button onClick={goHome} className="flex items-center gap-2 group">
          <span className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40 group-hover:scale-105 transition"><Zap className="w-5 h-5 text-white" /></span>
          <div className="text-left leading-tight">
            <p className="font-black text-sm text-white">ALG-FASTLOCK</p>
            <p className="text-[10px] text-zinc-400">معاينة فورية للملفات</p>
          </div>
        </button>

        {view !== "home" && (
          <button onClick={goBack} title="رجوع (Esc)" className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition">
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        <button onClick={openFileDialog} className="ml-1 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold shadow-lg shadow-violet-600/30 transition">
          <FolderOpen className="w-4 h-4" /> فتح ملف
        </button>
        <button onClick={openFolderDialog} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
          <Folder className="w-4 h-4" /> فتح مجلد
        </button>

        <div className="ml-auto flex items-center gap-2 bg-white/10 border border-white/10 rounded-xl px-3 py-2 w-64">
          <Search className="w-4 h-4 text-zinc-400" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(-1); }}
            placeholder={folderPath ? "ابحث في هذا المجلد... (Ctrl+F)" : "ابحث في الأخيرة..."}
            className="bg-transparent outline-none text-sm text-white placeholder:text-zinc-500 w-full"
          />
        </div>
      </div>

      {loading && <div className="h-0.5 bg-violet-500 animate-pulse" />}

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside className="w-64 shrink-0 bg-zinc-900/50 border-l border-white/10 p-3 overflow-auto">
          <p className="px-2 pb-1.5 text-zinc-400 font-bold text-[10px]">الأماكن السريعة</p>
          {specials.map((s) => (
            <button key={s.path} onClick={() => openPath(s.path)} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 text-zinc-200 text-sm transition">
              <HardDrive className="w-4 h-4 text-violet-400 shrink-0" />
              <span className="truncate" dir="ltr">{s.name}</span>
            </button>
          ))}

          {pins.length > 0 && (
            <>
              <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">المثبّتة</p>
              {pins.map((pin) => (
                <div key={pin.path} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 transition">
                  <button onClick={() => openPath(pin.path)} className="flex items-center gap-2.5 flex-1 min-w-0 text-right">
                    <Star className="w-3.5 h-3.5 text-amber-400 shrink-0 fill-amber-400" />
                    <span className="truncate text-[12px] text-zinc-300" dir="ltr">{pin.name}</span>
                  </button>
                  <button onClick={() => persistPins(pins.filter((x) => x.path !== pin.path))}
                    className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 transition" title="إلغاء التثبيت">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </>
          )}

          <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">الملفات الأخيرة</p>
          {shownRecents.length === 0 && <p className="px-2 text-zinc-600 text-xs">{recents.length ? "لا نتائج مطابقة" : "لا توجد ملفات بعد"}</p>}
          {shownRecents.map((p) => {
            const base = p.split(/[\\/]/).pop() || p;
            return (
              <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 text-right transition">
                <Clock3 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span className="truncate text-[12px] text-zinc-300" dir="ltr">{base}</span>
              </button>
            );
          })}

          {/* Settings (items 10, 12, 19) */}
          <div className="mt-5 pt-4 border-t border-white/10">
            <p className="px-2 pb-2 text-zinc-400 font-bold text-[10px] flex items-center gap-1.5"><Settings className="w-3 h-3" /> الإعدادات</p>
            <button onClick={toggleContextMenu} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
              <ShieldCheck className={`w-4 h-4 shrink-0 ${ctxOn ? "text-emerald-400" : "text-zinc-500"}`} />
              <span className="text-[12px] text-zinc-300">قائمة السياق في ويندوز</span>
              <span className={`mr-auto w-8 h-4 rounded-full relative transition ${ctxOn ? "bg-emerald-500" : "bg-zinc-600"}`}>
                <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${ctxOn ? "right-4.5" : "right-0.5"}`} style={{ right: ctxOn ? "18px" : "2px" }} />
              </span>
            </button>
            <button onClick={resetDefaults} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
              <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
              <span className="text-[12px] text-zinc-300">إعادة الافتراضي لويندوز</span>
            </button>
            <button onClick={checkUpdates} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-right hover:bg-white/10 transition">
              <RefreshCw className="w-4 h-4 text-zinc-500 shrink-0" />
              <span className="text-[12px] text-zinc-300">فحص التحديثات...</span>
            </button>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 text-[10px] text-zinc-600 leading-relaxed">
            <p>• Ctrl + O فتح ملف — Ctrl + E فتح مجلد</p>
            <p>• Ctrl + F بحث — Esc رجوع</p>
            <p>• أسهم ← → للتنقل بين الملفات</p>
            <p>• Ctrl + / − تكبير خط القراءة</p>
            <p>• Ctrl + Alt + Space إظهار/إخفاء النافذة</p>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 flex">
          {view === "preview" && current && (
            <>
              {/* key by file id so viewer state never leaks between files of the same type */}
              <div key={current.id} className="flex-1 min-w-0">{renderViewer()}</div>
              <div className="w-80 shrink-0 border-r border-white/10 bg-zinc-900/60 p-4 overflow-auto">
                <FileGlyph type={current.type} ext={current.ext} size="lg" />
                <p className="text-white font-bold break-all mt-3 text-sm" dir="ltr">{current.name}</p>
                <p className="text-zinc-400 text-xs mt-1">{TYPE_LABEL[current.type]}</p>
                <dl className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-zinc-500">الحجم</dt><dd className="text-zinc-200 mono" dir="ltr">{current.size}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-zinc-500">التعديل</dt><dd className="text-zinc-200" dir="ltr">{current.modified}</dd></div>
                </dl>
                <p className="mt-3 text-[11px] text-zinc-500 break-all leading-relaxed" dir="ltr">{current.id}</p>
                <div className="mt-4 space-y-2">
                  <button onClick={() => fl.openDefault(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm transition"><ExternalLink className="w-4 h-4" /> فتح بالبرنامج الافتراضي</button>
                  <div className="flex gap-2">
                    <button onClick={togglePin} className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm transition ${pinned ? "bg-amber-500/20 border border-amber-400/40 text-amber-300" : "bg-white/10 hover:bg-white/15 text-white"}`}>
                      <Star className={`w-4 h-4 ${pinned ? "fill-amber-300" : ""}`} /> {pinned ? "مثبَّت" : "تثبيت"}
                    </button>
                    <button onClick={() => { navigator.clipboard.writeText(current.id).then(() => showToast("تم نسخ المسار")).catch(() => showToast("تعذّر النسخ")); }}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition">
                      <Copy className="w-4 h-4" /> نسخ المسار
                    </button>
                  </div>
                  <button onClick={() => fl.showInFolder(current.id)} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm transition"><Folder className="w-4 h-4" /> إظهار في المجلد</button>
                  {parentOf(current.id) && (
                    <button onClick={() => openPath(parentOf(current.id))} className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-sm transition"><ArrowUp className="w-4 h-4" /> مجلد الأب</button>
                  )}
                </div>
              </div>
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
                <div className="mr-auto flex items-center gap-1.5">
                  <button onClick={() => setFolderMode("grid")} title="شبكة" className={`p-1.5 rounded-lg transition ${folderMode === "grid" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><LayoutGrid className="w-4 h-4" /></button>
                  <button onClick={() => setFolderMode("list")} title="قائمة (للأداء مع آلاف الملفات)" className={`p-1.5 rounded-lg transition ${folderMode === "list" ? "bg-violet-600 text-white" : "text-zinc-400 hover:bg-white/10"}`}><List className="w-4 h-4" /></button>
                </div>
              </div>

              {/* item 15 — filter chips + sort */}
              <div className="flex items-center gap-1.5 px-4 py-2 border-b border-white/10 overflow-x-auto whitespace-nowrap shrink-0">
                {FILTERS.map((f) => (
                  <button key={f.id} onClick={() => { setFilter(f.id); setActiveIdx(-1); }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition ${filter === f.id ? "bg-violet-600 text-white" : "bg-white/5 text-zinc-400 hover:bg-white/10 border border-white/10"}`}>
                    {f.label}
                  </button>
                ))}
                <div className="mr-auto flex items-center gap-1">
                  {([["name", "الاسم"], ["size", "الحجم"], ["date", "التاريخ"]] as [SortKey, string][]).map(([k, label]) => (
                    <button key={k} onClick={() => setSort((s) => s.key === k ? { key: k, dir: s.dir === 1 ? -1 : 1 } : { key: k, dir: 1 })}
                      className={`px-2 py-1 rounded-lg text-[11px] transition ${sort.key === k ? "bg-white/15 text-white font-bold" : "text-zinc-500 hover:text-zinc-300"}`}>
                      {label}{sort.key === k ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                  ))}
                  <ArrowDownUp className="w-3.5 h-3.5 text-zinc-600" />
                </div>
              </div>

              <div className="flex-1 min-h-0">
                {filtered.length === 0 ? (
                  <p className="text-zinc-600 text-sm mt-8 text-center">لا توجد عناصر مطابقة</p>
                ) : folderMode === "grid" ? (
                  <div className="h-full overflow-auto p-4">
                    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                      {filtered.map((c, i) => {
                        const t: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                        const isImg = t === "image";
                        return (
                          <button key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                            className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition text-center ${i === activeIdx ? "bg-violet-600/30 border-violet-400/40" : "border-transparent hover:bg-white/5 hover:border-white/10"}`}
                            style={{ contentVisibility: "auto", containIntrinsicSize: "110px" }}>
                            {isImg ? (
                              <div className="w-full h-16 rounded-lg overflow-hidden bg-sky-500/20 flex items-center justify-center">
                                <img src={fastlockUrl(c.path)} alt="" loading="lazy" className="w-full h-full object-cover" />
                              </div>
                            ) : (
                              <FileGlyph type={t} ext={c.ext} />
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
                    emptyText="لا توجد عناصر مطابقة"
                    renderRow={(c, i) => {
                      const t: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                      return (
                        <div key={c.path} data-idx={i} onClick={() => openPath(c.path)}
                          className={`h-10 flex items-center gap-3 px-4 mx-1 rounded-lg cursor-pointer ${i === activeIdx ? "bg-violet-600/30 border border-violet-400/40" : "hover:bg-white/5 border border-transparent"}`}>
                          <FileGlyph type={t} ext={c.ext} size="sm" />
                          <span className="text-sm text-zinc-200 truncate flex-1" dir="ltr">{c.name}</span>
                          <span className="text-[11px] text-zinc-500 w-24 shrink-0">{TYPE_LABEL[t]}</span>
                          <span className="text-[11px] text-zinc-500 mono w-20 text-right shrink-0">{c.isDir ? "—" : formatBytes(c.sizeBytes)}</span>
                          <span className="text-[11px] text-zinc-600 w-32 text-right shrink-0 hidden lg:block" dir="ltr">{c.isDir ? "" : formatDate(c.modified)}</span>
                        </div>
                      );
                    }}
                  />
                )}
              </div>
              <div className="px-4 py-1.5 bg-white/5 border-t border-white/10 text-[11px] text-zinc-500">
                {filtered.length} عنصر معروض من {children.length}
                {activeIdx >= 0 && filtered[activeIdx] && <span className="text-violet-300 mr-2">— Enter للفتح</span>}
              </div>
            </div>
          )}

          {view === "home" && (
            <div className="flex-1 min-w-0 overflow-auto p-6">
              {/* Drop zone */}
              <div className={`rounded-3xl border-2 border-dashed transition ${drag ? "border-violet-400 bg-violet-500/10" : "border-white/15 bg-white/[.03]"} p-10 text-center`}>
                <div className="w-16 h-16 mx-auto rounded-2xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center"><Upload className="w-8 h-8 text-violet-300" /></div>
                <p className="text-white font-bold text-lg mt-4">اسحب أي ملف هنا للمعاينة الفورية</p>
                <p className="text-zinc-400 text-sm mt-1">أو اختر ملفاً / مجلداً من الأزرار بالأعلى</p>
                <div className="flex justify-center gap-3 mt-5">
                  <button onClick={openFileDialog} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm">فتح ملف</button>
                  <button onClick={openFolderDialog} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold">فتح مجلد</button>
                </div>
              </div>

              {/* Quick access tiles */}
              <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">الأماكن السريعة</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {specials.map((s) => (
                  <button key={s.path} onClick={() => openPath(s.path)} className="flex items-center gap-3 p-3 rounded-2xl bg-white/[.04] hover:bg-white/10 border border-white/10 transition text-right">
                    <HardDrive className="w-5 h-5 text-violet-400" />
                    <span className="text-sm text-zinc-200 truncate" dir="ltr">{s.name}</span>
                  </button>
                ))}
              </div>

              {/* Recent files */}
              <p className="text-zinc-400 font-bold text-xs mt-6 mb-3">الملفات الأخيرة</p>
              {recents.length === 0 ? (
                <p className="text-zinc-600 text-sm">لا توجد ملفات بعد — افتح ملفاً لبدء المعاينة.</p>
              ) : shownRecents.length === 0 ? (
                <p className="text-zinc-600 text-sm">لا توجد نتائج مطابقة لبحثك.</p>
              ) : (
                <div className="space-y-1">
                  {shownRecents.map((p) => {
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
          <div className="text-white font-black text-2xl flex items-center gap-3"><Upload className="w-8 h-8" /> أفلت الملف للمعاينة الفورية</div>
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
