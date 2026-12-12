import { useCallback, useEffect, useRef, useState } from "react";
import {
  X, Pin, PinOff, Copy, ExternalLink, ChevronLeft, ChevronRight,
  ZoomIn, ZoomOut, Image as ImageIcon, FolderOpen, Upload,
} from "lucide-react";
import { toPng } from "html-to-image";
import {
  fastlockUrl, formatBytes, formatDate, typeOfFile,
  type FileInfo, type FileType, type VFile,
} from "./data";
import { parentOf } from "./navigation";
import { useApp } from "./settings";
import {
  CodeViewer, MediaViewer, PdfViewer, ArchiveViewer,
  OfficeViewer, FallbackViewer,
} from "./components/Viewers";

/**
 * Floating always-on-top preview window (#preview route). Shows a file the
 * moment the global hotkey (or Space in the app) grabs it — arrows move
 * between sibling files, images zoom, any file can be dropped in, and the
 * window remembers its position, size, opacity and pin state.
 */
export default function Floating() {
  const { s, set, t } = useApp();
  const [file, setFile] = useState<VFile | null>(null);
  const [siblings, setSiblings] = useState<FileInfo[]>([]);
  const [idx, setIdx] = useState(-1);
  const [zoom, setZoom] = useState(100);
  const [drag, setDrag] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [codeSize, setCodeSize] = useState(14);
  const contentRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fl = () => window.fastlock;

  const showToast = useCallback((m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async (p: string) => {
    if (!p) return;
    try {
      const info = await fl().stat(p);
      if (info.isDir) {
        // Folders belong in the full app.
        await fl().previewOpenMain(p);
        await fl().previewHide();
        return;
      }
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
      if (type === "image" || type === "pdf" || type === "video" || type === "audio") v.src = fastlockUrl(p);
      if (type === "code" || type === "text") v.text = await fl().readText(p);
      if (type === "archive") v.archiveEntries = await fl().archiveEntries(p);
      if (type === "office") {
        try { v.office = (await fl().parseOffice(p)) || undefined; } catch { v.office = undefined; }
      }
      setFile(v);
      setZoom(100);

      // Sibling files of the same type for ← → navigation.
      let next: FileInfo[] = [];
      let nextIdx = -1;
      try {
        const parent = parentOf(p);
        if (parent) {
          const kids = await fl().readDir(parent);
          next = kids.filter((k) => !k.isDir && typeOfFile(k.ext) === type);
          nextIdx = next.findIndex((k) => k.path === p);
        }
      } catch { /* no siblings */ }
      setSiblings(next);
      setIdx(nextIdx);

      if (type !== "image") fl().previewShown({ type });
    } catch (e: any) {
      showToast(t("toast.openFail", { msg: e?.message || String(e) }));
    }
  }, [showToast, t]);

  useEffect(() => {
    const off = fl().onPreviewShow((p) => { void load(p); });
    fl().previewReady();
    return off;
  }, [load]);

  const step = useCallback((dir: 1 | -1) => {
    if (!siblings.length) return;
    const next = (idx + dir + siblings.length) % siblings.length;
    void load(siblings[next].path);
  }, [siblings, idx, load]);

  // Keyboard: Esc hides, ← → navigate, +/- zoom images.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { void fl().previewHide(); return; }
      if (e.key === "ArrowRight") { e.preventDefault(); step(1); return; }
      if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); return; }
      if ((e.key === "+" || e.key === "=") && file?.type === "image") setZoom((z) => Math.min(400, z + 25));
      if (e.key === "-" && file?.type === "image") setZoom((z) => Math.max(25, z - 25));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, file]);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    let p = "";
    try { p = fl().pathForFile(f); } catch { /* ignore */ }
    if (p) void load(p);
  };

  const copyPng = async () => {
    const node = contentRef.current;
    if (!node) return;
    try {
      const dataUrl = await toPng(node, { pixelRatio: 2, backgroundColor: "#0b1220" });
      const ok = await fl().copyPng(dataUrl);
      showToast(ok ? t("toast.pngCopied") : t("toast.pngFail"));
    } catch {
      showToast(t("toast.pngFail"));
    }
  };

  const openInApp = async () => {
    if (!file) return;
    await fl().previewOpenMain(file.id);
    await fl().previewHide();
  };

  const onImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0) {
      void fl().previewShown({ type: "image", aspect: img.naturalHeight / img.naturalWidth });
    }
  };

  const renderBody = () => {
    if (!file) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-6">
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
            <Upload className="w-7 h-7 text-zinc-500" />
          </div>
          <p className="text-zinc-400 text-sm">{t("fl.noFile")}</p>
        </div>
      );
    }
    if (file.type === "image" && file.src) {
      return (
        <div
          className="flex-1 overflow-hidden flex items-center justify-center relative bg-[var(--vbg)]"
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setZoom((z) => Math.min(400, Math.max(25, z + (e.deltaY < 0 ? 10 : -10))));
            }
          }}
        >
          <img
            src={file.src}
            alt={file.name}
            onLoad={onImageLoad}
            className="max-h-full max-w-full object-contain transition-transform duration-100"
            style={{ transform: `scale(${zoom / 100})` }}
            draggable={false}
          />
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/55 backdrop-blur border border-white/10">
            <button onClick={() => setZoom((z) => Math.max(25, z - 25))} title={t("fl.zoomOut")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-200"><ZoomOut className="w-4 h-4" /></button>
            <span className="text-[11px] text-zinc-300 mono w-10 text-center">{zoom}%</span>
            <button onClick={() => setZoom((z) => Math.min(400, z + 25))} title={t("fl.zoomIn")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-200"><ZoomIn className="w-4 h-4" /></button>
            <button onClick={() => setZoom(100)} title={t("fl.resetZoom")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-200"><ImageIcon className="w-4 h-4" /></button>
          </div>
        </div>
      );
    }
    switch (file.type) {
      case "pdf": return <PdfViewer file={file} />;
      case "video": case "audio": return <MediaViewer file={file} />;
      case "archive": return (
        <ArchiveViewer
          file={file}
          onPreviewEntry={(entry) => {
            fl().extractArchiveEntry(file.id, entry)
              .then((tmp) => load(tmp))
              .catch((e: any) => showToast(t("toast.archPreviewFail", { msg: e?.message || String(e) })));
          }}
          toast={showToast}
          notify={(title, body) => { void fl().notify(title, body); }}
        />
      );
      case "code": case "text": return <CodeViewer file={file} fontSize={codeSize} setFontSize={setCodeSize} />;
      case "office": return file.office ? <OfficeViewer file={file} /> : <FallbackViewer file={file} />;
      default: return <FallbackViewer file={file} />;
    }
  };

  const showNav = siblings.length > 1 && idx >= 0;

  return (
    <div
      data-ftheme={s.floating.theme}
      className="fl-root h-screen w-screen overflow-hidden flex flex-col text-zinc-100 select-none"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      {/* header — drag region */}
      <div className="fl-head shrink-0 flex items-center gap-2 px-3 h-11 border-b border-white/10">
        <span className="w-6 h-6 rounded-lg bg-violet-600 flex items-center justify-center shrink-0">
          <FolderOpen className="w-3.5 h-3.5 text-white" />
        </span>
        <p className="flex-1 min-w-0 truncate text-[12.5px] font-bold text-zinc-200" dir="ltr" title={file?.name}>
          {file?.name || t("fl.enterPath")}
        </p>
        {showNav && (
          <span className="text-[10px] text-zinc-500 mono shrink-0" dir="ltr">{idx + 1}/{siblings.length}</span>
        )}
        <div className="fl-nodrag flex items-center gap-1 shrink-0">
          <button
            onClick={() => void fl().previewPin(!s.floating.pin).then(() => {})}
            title={s.floating.pin ? t("fl.unpin") : t("fl.pin")}
            className={`p-1.5 rounded-lg transition ${s.floating.pin ? "bg-violet-600/30 text-violet-300" : "hover:bg-white/10 text-zinc-400"}`}
          >
            {s.floating.pin ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>
          <label title={t("fl.opacity")} className="flex items-center gap-1.5 px-1 text-zinc-500">
            <input
              type="range"
              min={35}
              max={100}
              value={Math.round(s.floating.opacity * 100)}
              onChange={(e) => set({ floating: { opacity: Number(e.target.value) / 100 } })}
              className="w-16 accent-violet-500"
            />
          </label>
          <button onClick={() => void copyPng()} title={t("fl.copyPng")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400"><Copy className="w-3.5 h-3.5" /></button>
          <button onClick={() => void openInApp()} title={t("fl.openInApp")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400"><ExternalLink className="w-3.5 h-3.5" /></button>
          <button onClick={() => void fl().previewHide()} title={t("set.close")} className="p-1.5 rounded-lg hover:bg-red-500/80 text-zinc-300 hover:text-white transition"><X className="w-4 h-4" /></button>
        </div>
      </div>

      {/* content */}
      <div ref={contentRef} className="fl-body flex-1 min-h-0 relative flex flex-col bg-[var(--vbg)]">
        {renderBody()}

        {showNav && (
          <>
            <button
              onClick={() => step(-1)}
              title={t("fl.prev")}
              className="absolute inset-y-0 start-0 w-9 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              onClick={() => step(1)}
              title={t("fl.next")}
              className="absolute inset-y-0 end-0 w-9 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* footer */}
      <div className="fl-foot shrink-0 h-7 flex items-center gap-3 px-3 border-t border-white/10 text-[10.5px] text-zinc-500">
        {file && <span className="mono truncate" dir="ltr">{file.size}</span>}
        {showNav && (
          <span className="ms-auto flex items-center gap-1">
            <kbd className="px-1 rounded bg-white/10 mono">←</kbd>
            <kbd className="px-1 rounded bg-white/10 mono">→</kbd>
          </span>
        )}
      </div>

      {drag && (
        <div className="absolute inset-0 z-40 bg-violet-600/25 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
          <div className="text-white font-black text-lg flex items-center gap-2"><Upload className="w-5 h-5" /> {t("drag.overlay")}</div>
        </div>
      )}

      {toast && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl bg-zinc-900/95 border border-white/15 shadow-2xl text-xs text-white slide-up">
          {toast}
        </div>
      )}
    </div>
  );
}
