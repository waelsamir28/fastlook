import { useEffect, useRef, useState } from "react";
import {
  ZoomIn, ZoomOut, Maximize2, RotateCcw,
  FileText, FileSpreadsheet, Presentation, File, Folder,
  Music, Film, Archive, Code2, Image as ImageIcon,
  Search, Download, ShieldCheck, Check, X, Eye, Plus, Minus, Sun, Moon, Wheat,
} from "lucide-react";
import { formatBytes, typeLabel, type FileType, type VFile } from "../data";
import { useApp } from "../settings";
import type { MsgKey } from "../i18n";

/* Shared glyph used by the file grid and folder browser. */
export function FileGlyph({ type, ext, size = "md" }: { type: FileType; ext?: string; size?: "sm" | "md" | "lg" }) {
  const dims = size === "lg" ? "w-14 h-14 rounded-2xl" : size === "sm" ? "w-8 h-8 rounded-lg" : "w-11 h-11 rounded-xl";
  const iconCls = size === "lg" ? "w-7 h-7" : size === "sm" ? "w-4 h-4" : "w-5 h-5";
  const Icon = type === "folder" ? Folder
    : type === "image" ? ImageIcon
    : type === "video" ? Film
    : type === "audio" ? Music
    : type === "archive" ? Archive
    : type === "code" ? Code2
    : type === "pdf" ? FileText
    : type === "office" ? (ext === "XLSX" || ext === "XLS" ? FileSpreadsheet : ext === "PPTX" || ext === "PPT" ? Presentation : FileText)
    : type === "design" ? ImageIcon
    : File;
  const color =
    type === "folder" ? "bg-amber-500"
    : type === "image" ? "bg-sky-500"
    : type === "video" ? "bg-violet-600"
    : type === "audio" ? "bg-pink-500"
    : type === "archive" ? "bg-yellow-500"
    : type === "code" ? "bg-emerald-600"
    : type === "pdf" ? "bg-red-500"
    : type === "office" ? "bg-blue-600"
    : type === "design" ? "bg-orange-500"
    : "bg-zinc-500";
  return (
    <div className={`${dims} ${color} flex items-center justify-center shadow-lg shrink-0 relative overflow-hidden`}>
      <div className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
      <Icon className={`${iconCls} text-white relative`} strokeWidth={2.2} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Fixed-row virtualized list — keeps folders/archives with thousands of      */
/* entries scrollable at 60fps by rendering only the visible window.          */
/* -------------------------------------------------------------------------- */
export function VirtualList<T>({
  items, rowH, renderRow, className = "", emptyText,
}: {
  items: T[];
  rowH: number;
  renderRow: (item: T, index: number) => React.ReactNode;
  className?: string;
  emptyText?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setHeight(el.clientHeight || 600);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (items.length === 0 && emptyText) {
    return <div className={`${className} flex items-center justify-center text-zinc-600 text-sm`}>{emptyText}</div>;
  }
  const total = items.length;
  const start = Math.max(0, Math.floor(scrollTop / rowH) - 5);
  const end = Math.min(total, Math.ceil((scrollTop + height) / rowH) + 5);
  return (
    <div ref={ref} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className={className}>
      <div style={{ height: total * rowH }}>
        <div style={{ transform: `translateY(${start * rowH}px)` }}>
          {items.slice(start, end).map((it, i) => renderRow(it, start + i))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Syntax highlighting (simple) ---------- */
function highlightLine(line: string): React.ReactNode[] {
  if (!line.trim()) return [line];
  const tokens = line.split(/("(?:[^"\\]|\\.)*")/g);
  return tokens.map((tok, ti) => {
    if (tok.startsWith('"')) return <span key={ti} className="text-amber-300">{tok}</span>;
    const words = tok.split(/(\b(?:using|namespace|public|private|class|void|if|else|for|return|new|import|def|from|print|true|false|null|True|False|None|var|const|let|function|async|await|func|interface|type|struct|enum|package|module)\b|\b\d+\.?\d*\b|[A-Z][A-Za-z0-9_]+)/g);
    return <span key={ti}>{words.map((w, wi) => {
      if (/^(using|namespace|public|private|class|void|if|else|for|return|new|import|def|from|print|true|false|null|True|False|None|var|const|let|function|async|await|func|interface|type|struct|enum|package|module)$/.test(w)) return <span key={wi} className="text-violet-400 font-bold">{w}</span>;
      if (/^\d/.test(w)) return <span key={wi} className="text-cyan-300">{w}</span>;
      if (/^[A-Z]/.test(w)) return <span key={wi} className="text-teal-300">{w}</span>;
      if (line.trim().startsWith("//") || line.trim().startsWith("#") || line.trim().startsWith("--")) return <span key={wi} className="text-zinc-500 italic">{w}</span>;
      return <span key={wi}>{w}</span>;
    })}</span>;
  });
}

/* ---------- Text / code viewer with reading mode (item 5) ---------- */
type ReadTheme = "dark" | "light" | "sepia";
const READ_THEMES: Record<ReadTheme, { bg: string; fg: string; num: string; labelKey: MsgKey; icon: React.ReactNode }> = {
  dark: { bg: "#1e1e2e", fg: "text-zinc-200", num: "text-zinc-600", labelKey: "read.dark", icon: <Moon className="w-3.5 h-3.5" /> },
  light: { bg: "#f7f7f5", fg: "text-slate-800", num: "text-slate-400", labelKey: "read.light", icon: <Sun className="w-3.5 h-3.5" /> },
  sepia: { bg: "#f4ead7", fg: "text-[#4a3f30]", num: "text-[#a89778]", labelKey: "read.sepia", icon: <Wheat className="w-3.5 h-3.5" /> },
};

export function CodeViewer({
  file, fontSize, setFontSize,
}: { file: VFile; fontSize: number; setFontSize: React.Dispatch<React.SetStateAction<number>> }) {
  const { t } = useApp();
  const lines = (file.text || "").split("\n");
  const isCsv = file.ext === "CSV" || file.ext === "TSV";
  const isJson = file.ext === "JSON";
  const [theme, setTheme] = useState<ReadTheme>("dark");
  const th = READ_THEMES[theme];
  const plain = theme !== "dark"; // reading mode renders plain text (no dark-palette highlight)
  return (
    <div className="h-full flex flex-col" style={{ background: th.bg }}>
      <div className="flex items-center gap-2 px-4 py-2 bg-[var(--vbar)] border-b border-white/10 shrink-0" dir="ltr">
        <Code2 className="w-4 h-4 text-violet-400" />
        <span className="text-xs text-zinc-300 mono">{t("code.meta", { ext: file.ext || "TEXT", n: lines.length })}</span>
        <div className="me-auto flex items-center gap-1.5">
          {/* font size */}
          <button onClick={() => setFontSize((s) => Math.max(9, s - 1))} title={t("read.fontDown")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><Minus className="w-3.5 h-3.5" /></button>
          <span className="text-[10px] text-zinc-400 w-7 text-center mono">{fontSize}</span>
          <button onClick={() => setFontSize((s) => Math.min(30, s + 1))} title={t("read.fontUp")} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><Plus className="w-3.5 h-3.5" /></button>
          <div className="w-px h-4 bg-white/15 mx-1" />
          {/* reading themes */}
          {(Object.keys(READ_THEMES) as ReadTheme[]).map((k) => (
            <button key={k} onClick={() => setTheme(k)}
              className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg border transition ${theme === k ? "bg-violet-500/30 border-violet-400/50 text-violet-200" : "bg-white/5 border-white/10 text-zinc-400 hover:bg-white/10"}`}>
              {READ_THEMES[k].icon} {t(READ_THEMES[k].labelKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-auto py-3 min-w-max" style={{ fontSize }}>
        {lines.map((line, i) => (
          <div key={i} className="flex hover:bg-black/5 px-0">
            <span className={`w-12 shrink-0 text-right pr-4 ${th.num} text-[11px] leading-6 select-none mono`} style={{ lineHeight: "1.7" }}>{i + 1}</span>
            <span className={`pl-4 leading-6 mono whitespace-pre ${th.fg}`} style={{ lineHeight: "1.7" }}>
              {isCsv || isJson || plain ? line : highlightLine(line)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Image Viewer (real local file via fastlock://) ---------- */
export function ImageViewer({ file }: { file: VFile }) {
  const { t } = useApp();
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState(true);
  return (
    <div className="h-full flex flex-col bg-[var(--vbg)]">
      <div className="flex-1 overflow-hidden flex items-center justify-center relative p-4" style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.06) 1px, transparent 1px)", backgroundSize: "22px 22px" }}>
        {file.src && <img src={file.src} alt={file.name} className="max-h-full max-w-full rounded-lg shadow-2xl transition-all duration-300 object-contain" style={{ transform: `scale(${zoom / 100})`, width: fit ? "auto" : undefined }} />}
      </div>
      <div className="flex items-center justify-center gap-2 py-2.5 bg-[var(--vbar)] border-t border-white/10">
        <button onClick={() => setZoom((z) => Math.max(25, z - 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomOut className="w-4 h-4" /></button>
        <span className="text-xs text-zinc-300 mono w-12 text-center">{zoom}%</span>
        <button onClick={() => setZoom((z) => Math.min(300, z + 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomIn className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-white/15 mx-2" />
        <button onClick={() => { setZoom(100); setFit((f) => !f); }} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"><Maximize2 className="w-3.5 h-3.5" /> {fit ? t("img.fit") : t("img.real")}</button>
        <button onClick={() => setZoom(100)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><RotateCcw className="w-4 h-4" /></button>
        <span className="text-[11px] text-zinc-500 ms-3 mono" dir="ltr">{file.size}</span>
      </div>
    </div>
  );
}

/* ---------- PDF Viewer — Chromium's built-in viewer has page navigation,
     zoom and text search (Ctrl+F); we add fullscreen (item 3). ---------- */
export function PdfViewer({ file }: { file: VFile }) {
  const { t } = useApp();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const h = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen().catch(() => {});
  };
  return (
    <div ref={wrapRef} className={`h-full flex flex-col bg-zinc-800 ${full ? "" : ""}`}>
      <div className="flex items-center gap-2 px-4 py-2 bg-black/40 border-b border-white/10 text-xs text-zinc-300">
        <FileText className="w-4 h-4 text-red-400" />
        <span className="mono truncate" dir="ltr">{file.name}</span>
        <span className="text-[10px] text-zinc-500 mx-2 hidden sm:inline">{t("pdf.hint")}</span>
        <button onClick={toggleFull} className="me-auto flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px]">
          <Maximize2 className="w-3.5 h-3.5" /> {full ? t("pdf.exitFull") : t("pdf.full")}
        </button>
        <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-400/30">PDF</span>
      </div>
      <iframe src={file.src} title={file.name} className="flex-1 w-full border-0 bg-white" />
    </div>
  );
}

/* ---------- Media Viewer (real playback via fastlock://) ---------- */
export function MediaViewer({ file }: { file: VFile }) {
  const isAudio = file.type === "audio";
  return (
    <div className={`h-full flex flex-col ${isAudio ? "bg-[var(--vbg)]" : "bg-black"}`}>
      <div className="flex items-center gap-2 px-4 py-2 bg-[var(--vbar)] border-b border-white/10 text-xs text-zinc-300">
        {isAudio ? <Music className="w-4 h-4 text-pink-400" /> : <Film className="w-4 h-4 text-violet-400" />}
        <span className="mono truncate" dir="ltr">{file.name}</span>
        <span className="me-auto px-2 py-0.5 rounded bg-white/10 text-zinc-300 border border-white/15">{file.ext}</span>
      </div>
      {isAudio ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white/5 border border-white/10 rounded-2xl p-6 text-center">
            <div className="w-24 h-24 mx-auto rounded-full bg-gradient-to-br from-pink-500 to-violet-600 flex items-center justify-center shadow-2xl shadow-pink-500/40"><Music className="w-12 h-12 text-white" /></div>
            <p className="text-white font-bold mt-5" dir="ltr">{file.name}</p>
            <p className="text-zinc-400 text-xs mt-1">{file.size}</p>
            <audio controls src={file.src} className="w-full mt-5 accent-pink-500" />
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-4 bg-black">
          <video src={file.src} controls autoPlay className="max-h-full max-w-full rounded-lg shadow-2xl bg-black" />
        </div>
      )}
    </div>
  );
}

/* ---------- Office viewer (item 4): DOCX / XLSX / PPTX ---------- */
export function OfficeViewer({ file }: { file: VFile }) {
  const { t } = useApp();
  const o = file.office;
  const [sheetIdx, setSheetIdx] = useState(0);
  if (!o) return <FallbackViewer file={file} />;
  const kindLabel = o.kind === "docx" ? t("office.word") : o.kind === "xlsx" ? t("office.excel") : t("office.ppt");
  return (
    <div className="h-full flex flex-col bg-[var(--vbg)]">
      <div className="flex items-center gap-2 px-4 py-2 bg-[var(--vbar)] border-b border-white/10 text-xs text-zinc-300 shrink-0">
        {o.kind === "xlsx" ? <FileSpreadsheet className="w-4 h-4 text-blue-400" /> : o.kind === "pptx" ? <Presentation className="w-4 h-4 text-orange-400" /> : <FileText className="w-4 h-4 text-blue-400" />}
        <span className="mono truncate" dir="ltr">{file.name}</span>
        <span className="text-[10px] text-zinc-500 mx-1">{kindLabel}</span>
        <span className="me-auto px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-400/30">{file.ext}</span>
      </div>

      {o.kind === "docx" && (
        <div className="flex-1 overflow-auto p-6 bg-[#f7f7f5]">
          <div className="max-w-3xl mx-auto paper shadow-xl rounded-lg p-10 min-h-full docx-preview text-slate-800" dangerouslySetInnerHTML={{ __html: o.html }} />
        </div>
      )}

      {o.kind === "xlsx" && (
        <div className="flex-1 overflow-auto paper" dir="ltr">
          <div className="sticky top-0 z-10 flex items-center gap-1 px-3 py-1.5 bg-slate-100 border-b border-slate-200">
            {o.sheets.map((s, i) => (
              <button key={s.name} onClick={() => setSheetIdx(i)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${sheetIdx === i ? "bg-blue-600 text-white shadow" : "paper text-slate-600 hover:bg-slate-200 border border-slate-200"}`}>
                {s.name}
              </button>
            ))}
          </div>
          {o.sheets[sheetIdx] && (
            <table className="border-collapse text-xs">
              <tbody>
                {o.sheets[sheetIdx].rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className={`border border-slate-200 px-2 py-1 min-w-[90px] max-w-[320px] truncate ${ri === 0 ? "bg-blue-50 font-bold text-blue-900" : "text-slate-700"}`}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {o.sheets[sheetIdx]?.truncated && (
            <p className="text-slate-400 text-[11px] p-3">{t("office.truncated")}</p>
          )}
        </div>
      )}

      {o.kind === "pptx" && (
        <div className="flex-1 overflow-auto p-6 space-y-4">
          {o.slides.length === 0 && <p className="text-zinc-500 text-sm text-center mt-8">{t("ppt.noText")}</p>}
          {o.slides.map((s) => (
            <div key={s.n} className="bg-white/[.04] border border-white/10 rounded-2xl p-5">
              <p className="text-[11px] font-black text-orange-400 mb-2">{t("ppt.slide", { n: s.n })}</p>
              <p className="text-zinc-200 text-sm leading-7 whitespace-pre-wrap">{s.text || "—"}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Archive viewer — search, integrity check (9), CSV export (8),
     selection + extraction (6), inline preview of entries (2), all
     virtualized (14). ---------- */
export function ArchiveViewer({
  file, onPreviewEntry, toast, notify,
}: {
  file: VFile;
  onPreviewEntry: (entryName: string) => void;
  toast: (m: string) => void;
  notify: (t: string, b: string) => void;
}) {
  const { t } = useApp();
  const entries = file.archiveEntries || [];
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<{ total: number; ok: number; failed: { name: string; error: string }[]; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const visible = q
    ? entries.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()))
    : entries;

  if (entries.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[var(--vbg)] p-8 text-center">
        <div className="w-20 h-20 rounded-2xl bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center"><Archive className="w-10 h-10 text-yellow-400" /></div>
        <p className="text-white font-bold mt-5" dir="ltr">{file.name}</p>
        <p className="text-zinc-400 text-sm mt-2 max-w-sm">{t("arch.unreadable")}</p>
      </div>
    );
  }

  const toggleSel = (name: string) => {
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const runCheck = async () => {
    setChecking(true);
    setCheck(null);
    try {
      const r = await fl().checkArchiveIntegrity(file.id);
      setCheck(r);
      if (r.failed.length === 0) toast(t("arch.checkToastOk", { ok: r.ok, total: r.total }));
      else toast(t("arch.checkToastFail", { n: r.failed.length, total: r.total }));
      notify(t("arch.checkTitle"), r.failed.length === 0
        ? t("arch.checkBodyOk", { name: file.name, n: r.ok })
        : t("arch.checkBodyFail", { name: file.name, n: r.failed.length }));
    } catch (e: any) {
      toast(t("arch.checkFail", { msg: e?.message || e }));
    } finally {
      setChecking(false);
    }
  };

  const exportList = async () => {
    try {
      const csv = "\uFEFF" + ["المسار,الحجم (بايت)", ...entries.map((e) => `"${e.name.replace(/"/g, '""')}",${e.size}`)].join("\r\n");
      const saved = await fl().saveText(file.name.replace(/\.[^.]+$/, "") + "-contents.csv", csv);
      if (saved) toast(t("arch.csvSaved"));
    } catch (e: any) {
      toast(t("arch.csvFail", { msg: e?.message || e }));
    }
  };

  const extractSelected = async () => {
    if (!sel.size || busy) return;
    setBusy(true);
    try {
      const r = await fl().extractArchiveEntries(file.id, [...sel]);
      if (r.canceled) return;
      const msg = t("arch.extracted", { n: r.done }) + (r.failed?.length ? t("arch.extractFailedPart", { n: r.failed.length }) : "");
      toast(msg + (r.dest ? t("arch.extractDest", { dest: r.dest }) : ""));
      notify(t("arch.extractTitle"), `${file.name} — ${msg}`);
      setSel(new Set());
    } catch (e: any) {
      toast(t("arch.extractFail", { msg: e?.message || e }));
    } finally {
      setBusy(false);
    }
  };

  const previewable = (name: string) => {
    if (name.endsWith("/")) return false;
    const ext = (name.match(/\.([^.\\/]+)$/) || [])[1]?.toUpperCase() || "";
    return ["PNG","JPG","JPEG","WEBP","GIF","BMP","ICO","SVG","AVIF","TIF","TIFF","PDF","MP4","MOV","WEBM","MKV","AVI","WMV","M4V","FLV","MP3","WAV","OGG","FLAC","M4A","AAC","WMA","OPUS","TXT","CSV","LOG","MD","JSON","XML","DOCX","XLSX","PPTX",
      "CS","PY","JS","TS","TSX","JSX","JAVA","C","CPP","H","GO","RS","PHP","RB","SH","HTML","CSS","SQL","YML","YAML","INI"].includes(ext);
  };

  return (
    <div className="h-full flex flex-col bg-[var(--vbg)]">
      {/* header + toolbar */}
      <div className="shrink-0 border-b border-white/10 p-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center"><Archive className="w-5 h-5 text-yellow-400" /></div>
          <div className="min-w-0">
            <p className="text-white font-bold text-sm truncate" dir="ltr">{file.name}</p>
            <p className="text-zinc-500 text-xs">{t("arch.entries", { n: entries.length })} • {file.size}</p>
          </div>
          <div className="me-auto flex items-center gap-1.5">
            <button onClick={runCheck} disabled={checking} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold transition disabled:opacity-50">
              <ShieldCheck className="w-3.5 h-3.5" /> {checking ? t("arch.checking") : t("arch.check")}
            </button>
            <button onClick={exportList} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-zinc-200 text-[11px] font-semibold transition">
              <Download className="w-3.5 h-3.5" /> {t("arch.exportCsv")}
            </button>
            <button onClick={extractSelected} disabled={!sel.size || busy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition disabled:opacity-40 disabled:cursor-not-allowed">
              <Download className="w-3.5 h-3.5" /> {busy ? t("arch.extracting") : `${t("arch.extract")}${sel.size ? ` (${sel.size})` : ""}`}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5">
          <Search className="w-3.5 h-3.5 text-zinc-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("arch.search")}
            className="bg-transparent outline-none text-xs text-white placeholder:text-zinc-600 w-full" />
          {q && <button onClick={() => setQ("")} className="text-zinc-500 hover:text-white"><X className="w-3.5 h-3.5" /></button>}
        </div>

        {check && (
          <div className={`rounded-lg border px-3 py-2 text-[11px] ${check.failed.length ? "bg-red-500/10 border-red-400/30 text-red-200" : "bg-emerald-500/10 border-emerald-400/30 text-emerald-200"}`}>
            <div className="flex items-center gap-2 font-bold">
              {check.failed.length === 0 ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
              {check.failed.length === 0
                ? t("arch.ok", { n: check.ok }) + (check.skipped ? t("arch.okSkipped", { n: check.skipped }) : "")
                : t("arch.failCount", { n: check.failed.length, total: check.total })}
              <button onClick={() => setCheck(null)} className="me-auto text-current opacity-60 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
            </div>
            {check.failed.slice(0, 4).map((f) => (
              <p key={f.name} className="truncate mono mt-0.5 opacity-80" dir="ltr">{f.name} — {f.error}</p>
            ))}
          </div>
        )}
      </div>

      {/* entries — virtualized */}
      <VirtualList
        items={visible}
        rowH={36}
        className="flex-1 overflow-auto py-1"
        emptyText={t("arch.noMatch")}
        renderRow={(e) => {
          const isDir = e.name.endsWith("/");
          const name = e.name.replace(/\/$/, "");
          const canPreview = previewable(e.name);
          const checked = sel.has(e.name);
          return (
            <div key={e.name} dir="ltr"
              className={`h-9 flex items-center gap-2 px-3 mx-1 rounded-lg group ${canPreview ? "cursor-pointer hover:bg-white/[.07]" : "hover:bg-white/[.04]"}`}
              onClick={() => canPreview && onPreviewEntry(e.name)}>
              <button onClick={(ev) => { ev.stopPropagation(); toggleSel(e.name); }}
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${checked ? "bg-violet-600 border-violet-500" : "border-zinc-600 hover:border-zinc-400"}`}
                title={t("arch.selectTip")}>
                {checked && <Check className="w-3 h-3 text-white" />}
              </button>
              {isDir ? <Folder className="w-4 h-4 text-yellow-400 shrink-0" /> : <File className="w-4 h-4 text-zinc-500 shrink-0" />}
              <span className="text-[12.5px] text-zinc-200 mono truncate flex-1" title={name}>{name}</span>
              {canPreview && <Eye className="w-3.5 h-3.5 text-zinc-600 group-hover:text-violet-400 shrink-0" />}
              <span className="text-[11px] text-zinc-500 mono w-16 text-right shrink-0">{isDir ? "—" : formatBytes(e.size)}</span>
            </div>
          );
        }}
      />
      <div className="shrink-0 px-4 py-1.5 bg-white/5 border-t border-white/10 text-[11px] text-zinc-500 flex items-center gap-3">
        <span>{q ? t("arch.shownOf", { n: visible.length, total: entries.length }) : t("arch.shown", { n: visible.length })}</span>
        {sel.size > 0 && <span className="text-violet-300">{t("arch.selected", { n: sel.size })}</span>}
        <span className="me-auto text-zinc-600">{t("arch.hint")}</span>
      </div>
    </div>
  );
}

// Small indirection so the viewer can call the bridge without importing App.
function fl() {
  return window.fastlock;
}

/* ---------- Fallback (design / unknown / unsupported office) ---------- */
export function FallbackViewer({ file }: { file: VFile }) {
  const { s, t } = useApp();
  return (
    <div className="h-full flex flex-col items-center justify-center bg-[var(--vbg)] p-8 text-center">
      <div className="w-24 h-24 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center"><FileGlyph type={file.type} ext={file.ext} size="lg" /></div>
      <p className="text-white font-black text-xl mt-5" dir="ltr">{file.name}</p>
      <p className="text-zinc-400 text-sm mt-1">{typeLabel(file.type, s.lang)} • {file.size}</p>
      <p className="text-zinc-500 text-xs mt-4 max-w-sm">{t("fb.noPreview")}</p>
    </div>
  );
}
