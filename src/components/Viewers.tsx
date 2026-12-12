import { useState } from "react";
import {
  ZoomIn, ZoomOut, Maximize2, RotateCcw,
  FileText, FileSpreadsheet, Presentation, File, Folder,
  Music, Film, Archive, Code2, Image as ImageIcon,
} from "lucide-react";
import { formatBytes, TYPE_LABEL, type FileType, type VFile } from "../data";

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

/* ---------- Syntax highlighting (simple) ---------- */
function highlightLine(line: string): React.ReactNode[] {
  if (!line.trim()) return [line];
  const tokens = line.split(/(\"(?:[^\"\\]|\\.)*\")/g);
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

export function CodeViewer({ file }: { file: VFile }) {
  const lines = (file.text || "").split("\n");
  const isCsv = file.ext === "CSV" || file.ext === "TSV";
  const isJson = file.ext === "JSON";
  return (
    <div className="h-full overflow-auto bg-[#1e1e2e]/90 text-left" dir="ltr">
      <div className="flex items-center gap-2 px-4 py-2 bg-black/30 border-b border-white/10 sticky top-0 z-10">
        <Code2 className="w-4 h-4 text-violet-400" />
        <span className="text-xs text-zinc-300 mono">{file.ext || "TEXT"} • {lines.length} سطر • UTF-8</span>
        <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-400/30">Syntax Highlighting</span>
      </div>
      <div className="py-3 min-w-max">
        {lines.map((line, i) => (
          <div key={i} className="flex hover:bg-white/5 px-0">
            <span className="w-12 shrink-0 text-right pr-4 text-zinc-600 text-[11px] leading-6 select-none mono">{i + 1}</span>
            <span className="pl-4 text-[12.5px] leading-6 text-zinc-200 mono whitespace-pre">{isCsv || isJson ? line : highlightLine(line)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Image Viewer (real local file via fastlock://) ---------- */
export function ImageViewer({ file }: { file: VFile }) {
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState(true);
  return (
    <div className="h-full flex flex-col bg-[#111118]">
      <div className="flex-1 overflow-hidden flex items-center justify-center relative p-4" style={{ backgroundImage: "radial-gradient(circle, rgba(255,255,255,.06) 1px, transparent 1px)", backgroundSize: "22px 22px" }}>
        {file.src && <img src={file.src} alt={file.name} className="max-h-full max-w-full rounded-lg shadow-2xl transition-all duration-300 object-contain" style={{ transform: `scale(${zoom / 100})`, width: fit ? "auto" : undefined }} />}
      </div>
      <div className="flex items-center justify-center gap-2 py-2.5 bg-black/40 border-t border-white/10">
        <button onClick={() => setZoom((z) => Math.max(25, z - 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomOut className="w-4 h-4" /></button>
        <span className="text-xs text-zinc-300 mono w-12 text-center">{zoom}%</span>
        <button onClick={() => setZoom((z) => Math.min(300, z + 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomIn className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-white/15 mx-2" />
        <button onClick={() => { setZoom(100); setFit((f) => !f); }} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"><Maximize2 className="w-3.5 h-3.5" /> {fit ? "ملاءمة" : "حقيقي"}</button>
        <button onClick={() => setZoom(100)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><RotateCcw className="w-4 h-4" /></button>
        <span className="text-[11px] text-zinc-500 mr-3 mono" dir="ltr">{file.size}</span>
      </div>
    </div>
  );
}

/* ---------- PDF Viewer (Chromium built-in viewer via fastlock://) ---------- */
export function PdfViewer({ file }: { file: VFile }) {
  return (
    <div className="h-full flex flex-col bg-zinc-800">
      <div className="flex items-center gap-2 px-4 py-2 bg-black/40 border-b border-white/10 text-xs text-zinc-300">
        <FileText className="w-4 h-4 text-red-400" />
        <span className="mono truncate" dir="ltr">{file.name}</span>
        <span className="ml-auto px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-400/30">PDF</span>
      </div>
      <iframe src={file.src} title={file.name} className="flex-1 w-full border-0 bg-white" />
    </div>
  );
}

/* ---------- Media Viewer (real playback via fastlock://) ---------- */
export function MediaViewer({ file }: { file: VFile }) {
  const isAudio = file.type === "audio";
  return (
    <div className={`h-full flex flex-col ${isAudio ? "bg-gradient-to-b from-[#1a1a2e] to-[#0b0b14]" : "bg-black"}`}>
      <div className="flex items-center gap-2 px-4 py-2 bg-black/40 border-b border-white/10 text-xs text-zinc-300">
        {isAudio ? <Music className="w-4 h-4 text-pink-400" /> : <Film className="w-4 h-4 text-violet-400" />}
        <span className="mono truncate" dir="ltr">{file.name}</span>
        <span className="ml-auto px-2 py-0.5 rounded bg-white/10 text-zinc-300 border border-white/15">{file.ext}</span>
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

/* ---------- Archive Viewer (real ZIP entries) ---------- */
export function ArchiveViewer({ file }: { file: VFile }) {
  const entries = file.archiveEntries || [];
  if (entries.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#1c1c26] p-8 text-center">
        <div className="w-20 h-20 rounded-2xl bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center"><Archive className="w-10 h-10 text-yellow-400" /></div>
        <p className="text-white font-bold mt-5" dir="ltr">{file.name}</p>
        <p className="text-zinc-400 text-sm mt-2 max-w-sm">تعذّرت قراءة محتويات هذا الأرشيف (قد يكون تالفاً أو مشفراً). استخدم «فتح بالبرنامج الافتراضي» لاستخراجه.</p>
      </div>
    );
  }
  return (
    <div className="h-full overflow-auto bg-[#1c1c26] p-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-11 h-11 rounded-xl bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center"><Archive className="w-6 h-6 text-yellow-400" /></div>
        <div><p className="text-white font-bold text-sm" dir="ltr">{file.name}</p><p className="text-zinc-500 text-xs">{entries.length} عنصر • {file.size}</p></div>
      </div>
      <div className="space-y-0.5">
        {entries.map((e) => {
          const isDir = e.name.endsWith("/");
          const name = e.name.replace(/\/$/, "");
          return (
            <div key={e.name} className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-white/5" dir="ltr">
              {isDir ? <Folder className="w-4 h-4 text-yellow-400 shrink-0" /> : <File className="w-4 h-4 text-zinc-500 shrink-0" />}
              <span className="text-sm text-zinc-200 mono truncate">{name}</span>
              <span className="ml-auto text-[11px] text-zinc-500 mono">{isDir ? "—" : formatBytes(e.size)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Fallback (Office / design / unknown) ---------- */
export function FallbackViewer({ file }: { file: VFile }) {
  return (
    <div className="h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#23232f] to-[#16161f] p-8 text-center">
      <div className="w-24 h-24 rounded-3xl bg-white/5 border border-white/10 flex items-center justify-center"><FileGlyph type={file.type} ext={file.ext} size="lg" /></div>
      <p className="text-white font-black text-xl mt-5" dir="ltr">{file.name}</p>
      <p className="text-zinc-400 text-sm mt-1">{TYPE_LABEL[file.type]} • {file.size}</p>
      <p className="text-zinc-500 text-xs mt-4 max-w-sm">لا تتوفر معاينة مدمجة لهذا النوع. استخدم زر «فتح بالبرنامج الافتراضي» لفتحه في تطبيقه الأصلي.</p>
    </div>
  );
}
