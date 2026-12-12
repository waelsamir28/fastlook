import { useCallback, useEffect, useRef, useState } from "react";
import {
  Zap, Search, Folder, HardDrive, Clock3, ExternalLink, FolderOpen, Home, ChevronRight,
  Upload, ArrowUp, FileWarning,
} from "lucide-react";
import {
  FileGlyph, CodeViewer, ImageViewer, PdfViewer, MediaViewer, ArchiveViewer, FallbackViewer,
} from "./components/Viewers";
import {
  fastlockUrl, formatBytes, formatDate, typeOfFile, TYPE_LABEL,
  type FileInfo, type VFile, type FileType,
} from "./data";

declare global {
  interface Window {
    fastlock: {
      openFile: () => Promise<string | null>;
      openDirectory: () => Promise<string | null>;
      stat: (p: string) => Promise<FileInfo>;
      readText: (p: string) => Promise<string>;
      readDir: (p: string) => Promise<FileInfo[]>;
      archiveEntries: (p: string) => Promise<{ name: string; size: number }[]>;
      openDefault: (p: string) => Promise<void>;
      showInFolder: (p: string) => Promise<void>;
      specialDirs: () => Promise<{ name: string; path: string }[]>;
      addRecent: (p: string) => Promise<boolean>;
      listRecents: () => Promise<string[]>;
      onOpenPath: (cb: (p: string) => void) => void;
    };
  }
}

type View = "home" | "folder" | "preview";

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

  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshRecents = useCallback(async () => {
    try {
      setRecents(await fl.listRecents());
    } catch {
      /* ignore */
    }
  }, []);

  const openPath = useCallback(
    async (p: string) => {
      if (!p) return;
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
          if (type === "archive" && info.ext === "ZIP") v.archiveEntries = await fl.archiveEntries(p);
          setCurrent(v);
          setFolderPath(null);
          setView("preview");
        }
        await fl.addRecent(p);
        await refreshRecents();
      } catch (e: any) {
        showToast("تعذّر فتح: " + (e?.message || e));
      } finally {
        setLoading(false);
      }
    },
    [showToast, refreshRecents]
  );

  useEffect(() => {
    fl.specialDirs().then(setSpecials).catch(() => {});
    refreshRecents();
    fl.onOpenPath((p) => openPath(p));
  }, [openPath, refreshRecents]);

  const openFileDialog = async () => {
    const p = await fl.openFile();
    if (p) openPath(p);
  };
  const openFolderDialog = async () => {
    const p = await fl.openDirectory();
    if (p) openPath(p);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = (e.dataTransfer.files as any)?.[0];
    if (f && f.path) openPath(f.path);
  };

  const filtered = query
    ? children.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
    : children;

  const renderViewer = () => {
    if (!current) return null;
    switch (current.type) {
      case "image": return <ImageViewer file={current} />;
      case "pdf": return <PdfViewer file={current} />;
      case "video": case "audio": return <MediaViewer file={current} />;
      case "archive": return <ArchiveViewer file={current} />;
      case "code": case "text": return <CodeViewer file={current} />;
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
        <button onClick={() => setView("home")} className="flex items-center gap-2 group">
          <span className="w-9 h-9 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40 group-hover:scale-105 transition"><Zap className="w-5 h-5 text-white" /></span>
          <div className="text-left leading-tight">
            <p className="font-black text-sm text-white">ALG-FASTLOCK</p>
            <p className="text-[10px] text-zinc-400">معاينة فورية للملفات</p>
          </div>
        </button>

        <button onClick={openFileDialog} className="ml-3 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold shadow-lg shadow-violet-600/30 transition">
          <FolderOpen className="w-4 h-4" /> فتح ملف
        </button>
        <button onClick={openFolderDialog} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
          <Folder className="w-4 h-4" /> فتح مجلد
        </button>

        <div className="ml-auto flex items-center gap-2 bg-white/10 border border-white/10 rounded-xl px-3 py-2 w-64">
          <Search className="w-4 h-4 text-zinc-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={folderPath ? "ابحث في هذا المجلد..." : "ابحث في الأخيرة..."}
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

          <p className="px-2 pt-4 pb-1.5 text-zinc-400 font-bold text-[10px]">الملفات الأخيرة</p>
          {recents.length === 0 && <p className="px-2 text-zinc-600 text-xs">لا توجد ملفات بعد</p>}
          {recents.map((p) => {
            const base = p.split(/[\\/]/).pop() || p;
            return (
              <button key={p} onClick={() => openPath(p)} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/10 text-right transition">
                <Clock3 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span className="truncate text-[12px] text-zinc-300" dir="ltr">{base}</span>
              </button>
            );
          })}

          <div className="mt-6 pt-4 border-t border-white/10 text-[10px] text-zinc-600 leading-relaxed">
            <p>• Ctrl + Alt + Space لإظهار/إخفاء النافذة</p>
            <p>• متاح من شريط المهام وصينية النظام</p>
            <p>• افتح أي ملف بـ «فتح بـ ALG-FASTLOCK»</p>
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 flex">
          {view === "preview" && current && (
            <>
              <div className="flex-1 min-w-0">{renderViewer()}</div>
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
              <div className="flex items-center gap-1 px-4 py-2.5 bg-white/5 border-b border-white/10 text-sm overflow-x-auto whitespace-nowrap">
                <button onClick={() => setView("home")} className="text-zinc-400 hover:text-white"><Home className="w-4 h-4 inline" /></button>
                {crumbsOf(folderPath).map((c, i) => (
                  <span key={c.path} className="flex items-center gap-1">
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
                    <button onClick={() => openPath(c.path)} className={i === crumbsOf(folderPath).length - 1 ? "text-white font-bold" : "text-zinc-400 hover:text-white"} dir="ltr">{c.name}</button>
                  </span>
                ))}
              </div>
              <div className="flex-1 overflow-auto p-4">
                {filtered.length === 0 ? (
                  <p className="text-zinc-600 text-sm mt-8 text-center">لا توجد عناصر مطابقة</p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-2">
                    {filtered.map((c) => {
                      const t: FileType = c.isDir ? "folder" : typeOfFile(c.ext);
                      return (
                        <button key={c.path} onClick={() => openPath(c.path)} onDoubleClick={() => openPath(c.path)} className="flex flex-col items-center gap-2 p-3 rounded-xl border border-transparent hover:bg-white/5 hover:border-white/10 transition text-center">
                          <FileGlyph type={t} ext={c.ext} />
                          <span className="text-[11px] leading-tight text-center break-all line-clamp-2 text-zinc-200" dir="ltr">{c.name}</span>
                          <span className="text-[9px] text-zinc-500 mono">{c.isDir ? "" : formatBytes(c.sizeBytes)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="px-4 py-1.5 bg-white/5 border-t border-white/10 text-[11px] text-zinc-500">{children.length} عنصر</div>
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
          <div className="text-white font-black text-2xl flex items-center gap-3"><Upload className="w-8 h-8" /> أفلت الملف للمعاينة الفورية</div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-zinc-900/90 backdrop-blur-2xl border border-white/15 shadow-2xl px-4 py-3">
          <FileWarning className="w-4 h-4 text-amber-400" />
          <p className="text-xs text-white font-semibold">{toast}</p>
        </div>
      )}
    </div>
  );
}
