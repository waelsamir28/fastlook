import { useEffect, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, SkipBack, SkipForward, Maximize2, FileText, FileSpreadsheet, Presentation, File, Folder, ChevronRight, ChevronDown, Music, Film, Archive, Code2, ZoomIn, ZoomOut, RotateCcw, Eye } from 'lucide-react';
import type { VFile } from '../data';

/* ---------- Syntax highlighting (simple) ---------- */
function highlightLine(line: string): React.ReactNode[] {
  if (!line.trim()) return [line];
  // simple approach: split by strings first
  const tokens = line.split(/("(?:[^"\\]|\\.)*")/g);
  return tokens.map((tok, ti) => {
    if (tok.startsWith('"')) return <span key={ti} className="text-amber-300">{tok}</span>;
    const words = tok.split(/(\b(?:using|namespace|public|private|class|void|if|else|for|return|new|import|def|from|print|true|false|null|True|False|None|var|const|let|function|async|await)\b|\b\d+\.?\d*\b|[A-Z][A-Za-z0-9_]+)/g);
    return <span key={ti}>{words.map((w, wi) => {
      if (/^(using|namespace|public|private|class|void|if|else|for|return|new|import|def|from|print|true|false|null|True|False|None|var|const|let|function|async|await)$/.test(w)) return <span key={wi} className="text-violet-400 font-bold">{w}</span>;
      if (/^\d/.test(w)) return <span key={wi} className="text-cyan-300">{w}</span>;
      if (/^[A-Z]/.test(w)) return <span key={wi} className="text-teal-300">{w}</span>;
      if (line.trim().startsWith('//') || line.trim().startsWith('#')) return <span key={wi} className="text-zinc-500 italic">{w}</span>;
      return <span key={wi}>{w}</span>;
    })}</span>;
  });
}

export function CodeViewer({ file }: { file: VFile }) {
  const lines = (file.codeContent || '').split('\n');
  const isCsv = file.ext === 'CSV';
  const isJson = file.ext === 'JSON';
  return (
    <div className="h-full overflow-auto bg-[#1e1e2e]/90 text-left" dir="ltr">
      <div className="flex items-center gap-2 px-4 py-2 bg-black/30 border-b border-white/10 sticky top-0 z-10">
        <Code2 className="w-4 h-4 text-violet-400" />
        <span className="text-xs text-zinc-300 mono">{file.codeLang || file.ext} • {lines.length} سطر • UTF-8</span>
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

/* ---------- Image Viewer ---------- */
export function ImageViewer({ file }: { file: VFile }) {
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState(true);
  if (file.ext === 'SVG') {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#2a2a3a,#12121c)] p-8">
        <div className="w-48 h-48 rounded-3xl bg-gradient-to-br from-cyan-400 to-violet-600 flex items-center justify-center shadow-2xl shadow-cyan-500/30">
          <svg viewBox="0 0 100 100" className="w-28 h-28"><path d="M50 10 L90 85 L10 85 Z" fill="white" opacity=".95"/><circle cx="50" cy="62" r="14" fill="#7c3aed"/></svg>
        </div>
        <p className="mt-6 text-white font-bold text-lg" dir="ltr">brand-logo.svg</p>
        <p className="text-zinc-400 text-sm mt-1">Vector • قابل للتكبير بلا فقدان جودة • 1024 × 1024</p>
        <div className="flex gap-2 mt-5">
          {['SVG', 'Scalable', 'Lightweight'].map(t => <span key={t} className="text-[11px] px-3 py-1 rounded-full bg-white/10 text-zinc-300 border border-white/15">{t}</span>)}
        </div>
      </div>
    );
  }
  if (file.type === 'design' && !file.imageUrl) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#1a1a2e] p-8 text-center">
        <div className="w-24 h-24 rounded-2xl bg-orange-500/20 border border-orange-400/30 flex items-center justify-center"><span className="text-3xl font-black text-orange-400">Ai</span></div>
        <p className="text-white font-bold mt-5 text-lg" dir="ltr">{file.name}</p>
        <p className="text-zinc-400 text-sm mt-2 max-w-sm">معاينة إليستريتور — يتم عرض الطبقات والمسارات مباشرة دون فتح البرنامج. Vector Artboard • CMYK</p>
        <div className="grid grid-cols-3 gap-3 mt-6 w-full max-w-md">
          {[{ l: 'الطبقات', v: '24' }, { l: 'المسارات', v: '1,204' }, { l: 'الألوان', v: 'CMYK' }].map(s => (
            <div key={s.l} className="bg-white/5 border border-white/10 rounded-xl p-3"><p className="text-white font-bold">{s.v}</p><p className="text-zinc-500 text-[11px]">{s.l}</p></div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="h-full flex flex-col bg-[#111118]">
      <div className="flex-1 overflow-hidden flex items-center justify-center relative p-4" style={{ backgroundImage: 'radial-gradient(circle, rgba(255,255,255,.06) 1px, transparent 1px)', backgroundSize: '22px 22px' }}>
        <img src={file.imageUrl} alt={file.name} className="max-h-full max-w-full rounded-lg shadow-2xl transition-all duration-300 object-contain" style={{ transform: `scale(${zoom / 100})`, width: fit ? 'auto' : undefined }} />
        {file.type === 'design' && <span className="absolute top-3 left-3 text-[10px] px-2.5 py-1 rounded-full bg-blue-600 text-white font-bold shadow-lg">PSD • Smart Object</span>}
      </div>
      <div className="flex items-center justify-center gap-2 py-2.5 bg-black/40 border-t border-white/10">
        <button onClick={() => setZoom(z => Math.max(25, z - 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomOut className="w-4 h-4" /></button>
        <span className="text-xs text-zinc-300 mono w-12 text-center">{zoom}%</span>
        <button onClick={() => setZoom(z => Math.min(300, z + 25))} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ZoomIn className="w-4 h-4" /></button>
        <div className="w-px h-5 bg-white/15 mx-2" />
        <button onClick={() => { setZoom(100); setFit(f => !f); }} className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"><Maximize2 className="w-3.5 h-3.5" /> {fit ? 'ملاءمة' : 'حقيقي'}</button>
        <button onClick={() => setZoom(100)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><RotateCcw className="w-4 h-4" /></button>
        <span className="text-[11px] text-zinc-500 mr-3 mono" dir="ltr">{file.dimensions} px</span>
      </div>
    </div>
  );
}

/* ---------- PDF Viewer ---------- */
export function PdfViewer({ file }: { file: VFile }) {
  const total = file.pages || 12;
  const [page, setPage] = useState(1);
  const titles = ['الملخص التنفيذي', 'الأداء المالي', 'نمو المبيعات', 'تحليل السوق', 'الخطة الاستراتيجية', 'الموارد البشرية', 'المخاطر', 'التوصيات', 'الملاحق أ', 'الملاحق ب', 'البيانات', 'الخاتمة'];
  return (
    <div className="h-full flex flex-col bg-[#2b2b33]">
      <div className="flex-1 overflow-auto p-5 flex justify-center">
        <div className="bg-white text-zinc-900 w-full max-w-[520px] rounded-md shadow-2xl p-7 min-h-[420px] slide-up" key={page}>
          <div className="flex items-center justify-between border-b-2 border-red-500 pb-3">
            <div><p className="font-black text-lg">التقرير السنوي 2026</p><p className="text-xs text-zinc-500">ALG FastLock • سرّي</p></div>
            <span className="text-[10px] px-2 py-1 bg-red-100 text-red-600 rounded font-bold">PDF</span>
          </div>
          <h3 className="font-bold text-base mt-5 text-zinc-800">{titles[(page - 1) % titles.length]}</h3>
          <div className="mt-3 space-y-2.5">
            {[92, 78, 85, 64].map((w, i) => <div key={i} className="h-2.5 rounded bg-zinc-200" style={{ width: `${w}%` }} />)}
          </div>
          <div className="grid grid-cols-3 gap-3 mt-6">
            {[{ l: 'الإيرادات', v: '+24%' }, { l: 'العملاء', v: '12.4K' }, { l: 'الرضا', v: '96%' }].map(s => (
              <div key={s.l} className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 text-center"><p className="font-black text-red-600">{s.v}</p><p className="text-[11px] text-zinc-500">{s.l}</p></div>
            ))}
          </div>
          <div className="mt-6 h-28 rounded-lg bg-gradient-to-br from-red-50 to-orange-50 border border-red-100 flex items-end gap-1.5 p-3">
            {[40, 65, 50, 80, 58, 92, 70, 100].map((h, i) => <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-red-500 to-orange-400" style={{ height: `${h}%` }} />)}
          </div>
          <p className="text-center text-[11px] text-zinc-400 mt-6 mono">— {page} —</p>
        </div>
      </div>
      <div className="flex items-center gap-3 px-4 py-2.5 bg-black/50 border-t border-white/10">
        <button onClick={() => setPage(p => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs">السابق</button>
        <input type="range" min={1} max={total} value={page} onChange={e => setPage(+e.target.value)} className="flex-1 accent-red-500 h-1.5 cursor-pointer" />
        <span className="text-xs text-white mono whitespace-nowrap">{page} / {total}</span>
        <button onClick={() => setPage(p => Math.min(total, p + 1))} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs">التالي</button>
      </div>
    </div>
  );
}

/* ---------- Office Viewer ---------- */
export function OfficeViewer({ file }: { file: VFile }) {
  const isXlsx = file.ext === 'XLSX';
  const isPptx = file.ext === 'PPTX';
  return (
    <div className="h-full overflow-auto bg-[#f8fafc] p-5">
      <div className="max-w-[560px] mx-auto">
        <div className="flex items-center gap-2 mb-4">
          {isXlsx ? <FileSpreadsheet className="w-5 h-5 text-green-600" /> : isPptx ? <Presentation className="w-5 h-5 text-orange-500" /> : <FileText className="w-5 h-5 text-blue-600" />}
          <span className="text-sm font-bold text-zinc-800" dir="ltr">{file.name}</span>
          <span className="ml-auto text-[10px] px-2 py-0.5 rounded bg-zinc-900 text-white">WebView2 Engine</span>
        </div>
        {isXlsx && (
          <div className="bg-white rounded-xl border border-zinc-200 overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead><tr className="bg-green-600 text-white">{['الشهر', 'المبيعات', 'المصاريف', 'الصافي'].map(h => <th key={h} className="px-4 py-2.5 text-right font-semibold">{h}</th>)}</tr></thead>
              <tbody>{[['يناير', '45,200', '28,100', '17,100'], ['فبراير', '48,900', '29,400', '19,500'], ['مارس', '52,300', '31,200', '21,100'], ['أبريل', '56,100', '33,800', '22,300']].map((r, i) => (
                <tr key={i} className={i % 2 ? 'bg-zinc-50' : ''}>{r.map((c, j) => <td key={j} className={`px-4 py-2.5 ${j === 3 ? 'font-bold text-green-700' : 'text-zinc-700'}`}>{c}</td>)}</tr>
              ))}</tbody>
            </table>
            <p className="px-4 py-2 text-[11px] text-zinc-400 border-t">4 صفوف • 4 أعمدة • Sheet1</p>
          </div>
        )}
        {isPptx && (
          <div className="space-y-3">
            {[1, 2, 3].map(n => (
              <div key={n} className="bg-white rounded-xl border border-zinc-200 p-5 shadow-sm flex gap-4">
                <span className="w-10 h-10 shrink-0 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center font-black">{n}</span>
                <div><p className="font-bold text-zinc-800">{['رؤية المنتج', 'خطة الإطلاق', 'الأرقام المتوقعة'][n - 1]}</p><p className="text-xs text-zinc-500 mt-1">شريحة {n} من {file.pages} • 16:9</p><div className="mt-2 h-2 rounded bg-zinc-100 w-56" /></div>
              </div>
            ))}
          </div>
        )}
        {!isXlsx && !isPptx && (
          <div className="bg-white rounded-xl border border-zinc-200 p-6 shadow-sm">
            <h3 className="font-black text-lg text-zinc-900">عقد تقديم خدمات — ALG</h3>
            <p className="text-xs text-zinc-400 mt-1">6 صفحات • تم التحويل عبر WebView2</p>
            <div className="mt-4 space-y-2">{[95, 88, 92, 70, 85].map((w, i) => <div key={i} className="h-3 rounded bg-zinc-100" style={{ width: `${w}%` }} />)}</div>
            <div className="mt-5 p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-800">البند 3.2: يلتزم الطرفان بسرية المعلومات وعدم الإفصاح عنها لغير الغير...</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Media Viewer ---------- */
export function MediaViewer({ file }: { file: VFile }) {
  const isAudio = file.type === 'audio';
  const totalSec = isAudio ? 48 * 60 + 12 : 2 * 60 + 47;
  const [playing, setPlaying] = useState(true);
  const [pos, setPos] = useState(34);
  const [vol, setVol] = useState(70);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setPos(p => (p >= totalSec ? 0 : p + 1)), 1000);
    return () => clearInterval(t);
  }, [playing, totalSec]);
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return (
    <div className="h-full flex flex-col bg-black" onWheel={e => setVol(v => Math.max(0, Math.min(100, v + (e.deltaY < 0 ? 5 : -5))))}>
      <div className="flex-1 relative overflow-hidden flex items-center justify-center">
        {!isAudio && file.imageUrl && <img src={file.imageUrl} className="absolute inset-0 w-full h-full object-cover opacity-90" alt="" />}
        {isAudio && (
          <div className="text-center px-6">
            <div className="w-28 h-28 mx-auto rounded-full bg-gradient-to-br from-pink-500 to-violet-600 flex items-center justify-center shadow-2xl shadow-pink-500/40 relative">
              <Music className="w-12 h-12 text-white" />
              {playing && <span className="absolute -inset-2 rounded-full border-2 border-pink-400/40 animate-ping" />}
            </div>
            <p className="text-white font-bold mt-5" dir="ltr">{file.name}</p>
            <p className="text-zinc-400 text-xs mt-1">MP3 • 320kbps • Stereo</p>
            <div className="flex items-end justify-center gap-1 h-10 mt-5">
              {[0.5, 0.9, 0.4, 1, 0.7, 0.85, 0.45, 0.95, 0.6, 0.8, 0.5, 0.9].map((d, i) => (
                <span key={i} className="w-1.5 rounded-full bg-gradient-to-t from-pink-500 to-violet-400 eq-bar" style={{ height: '100%', animationDelay: `${i * 0.09}s`, animationDuration: `${d}s`, animationPlayState: playing ? 'running' : 'paused' }} />
              ))}
            </div>
          </div>
        )}
        {!isAudio && (
          <button onClick={() => setPlaying(p => !p)} className="relative z-10 w-16 h-16 rounded-full bg-white/15 backdrop-blur border border-white/30 flex items-center justify-center hover:scale-110 transition">
            {playing ? <Pause className="w-7 h-7 text-white" /> : <Play className="w-7 h-7 text-white ml-1" />}
          </button>
        )}
        <span className="absolute top-3 left-3 text-[10px] px-2.5 py-1 rounded-full bg-black/60 text-white border border-white/20 backdrop-blur">{file.dimensions} • {file.ext}</span>
      </div>
      <div className="bg-zinc-950/95 border-t border-white/10 px-4 py-3 space-y-2.5">
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-zinc-400 mono w-10">{fmt(pos)}</span>
          <input type="range" min={0} max={totalSec} value={pos} onChange={e => setPos(+e.target.value)} className="flex-1 accent-violet-500 h-1.5 cursor-pointer" />
          <span className="text-[11px] text-zinc-400 mono w-10 text-left">{fmt(totalSec)}</span>
        </div>
        <div className="flex items-center gap-2">
          <button className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"><SkipBack className="w-4 h-4" /></button>
          <button onClick={() => setPlaying(p => !p)} className="w-10 h-10 rounded-full bg-violet-600 hover:bg-violet-500 flex items-center justify-center text-white shadow-lg shadow-violet-600/40">{playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}</button>
          <button className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"><SkipForward className="w-4 h-4" /></button>
          <div className="flex items-center gap-2 mr-2">
            <button onClick={() => setMuted(m => !m)} className="text-zinc-300">{muted || vol === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}</button>
            <input type="range" min={0} max={100} value={muted ? 0 : vol} onChange={e => { setVol(+e.target.value); setMuted(false); }} className="w-24 accent-violet-500 h-1 cursor-pointer" />
            <span className="text-[11px] text-zinc-400 mono w-8">{muted ? 0 : vol}%</span>
          </div>
          <span className="mr-auto text-[10px] text-zinc-500 hidden sm:block">عجلة الماوس للصوت • مسافة للإيقاف</span>
          <Film className="w-4 h-4 text-zinc-500" />
        </div>
      </div>
    </div>
  );
}

/* ---------- Archive Viewer ---------- */
export function ArchiveViewer({ file }: { file: VFile }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ 'src/': true, 'assets/': true });
  return (
    <div className="h-full overflow-auto bg-[#1c1c26] p-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-11 h-11 rounded-xl bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center"><Archive className="w-6 h-6 text-yellow-400" /></div>
        <div><p className="text-white font-bold text-sm" dir="ltr">{file.name}</p><p className="text-zinc-500 text-xs">عرض الشجرة دون فك الضغط • {file.size}</p></div>
        <span className="mr-auto text-[10px] px-2.5 py-1 rounded-full bg-yellow-500/15 text-yellow-300 border border-yellow-400/25">Compression: 68%</span>
      </div>
      <div className="space-y-1">
        {(file.archiveTree || []).map(item => (
          <div key={item.name}>
            <button onClick={() => item.children && setOpen(o => ({ ...o, [item.name]: !o[item.name] }))} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-white/5 text-left" dir="ltr">
              {item.children ? (open[item.name] ? <ChevronDown className="w-4 h-4 text-zinc-500" /> : <ChevronRight className="w-4 h-4 text-zinc-500" />) : <span className="w-4" />}
              <Folder className="w-4 h-4 text-yellow-400 shrink-0" />
              <span className="text-sm text-zinc-200 mono">{item.name}</span>
              <span className="ml-auto text-[11px] text-zinc-500 mono">{item.size}</span>
            </button>
            {item.children && open[item.name] && (
              <div className="ml-6 border-l border-white/10 pl-2 space-y-0.5">
                {item.children.map(c => (
                  <div key={c.name} className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/5" dir="ltr">
                    <File className="w-3.5 h-3.5 text-zinc-500" />
                    <span className="text-xs text-zinc-300 mono">{c.name}</span>
                    <span className="ml-auto text-[11px] text-zinc-500 mono">{c.size}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-400 mono">{c.ratio}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-center text-[11px] text-zinc-600 mt-5">انقر مرتين على ملف لاستخراجه • Enter لفتحه بالبرنامج الافتراضي</p>
    </div>
  );
}

/* ---------- Folder Viewer ---------- */
export function FolderViewer({ file }: { file: VFile }) {
  const s = file.folderStats!;
  const [count, setCount] = useState(0);
  useEffect(() => { const t = setInterval(() => setCount(c => Math.min(s.files, c + Math.ceil(s.files / 20))), 40); return () => clearInterval(t); }, [s.files]);
  return (
    <div className="h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#23232f] to-[#16161f] p-8 text-center">
      <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-yellow-300 to-amber-500 flex items-center justify-center shadow-2xl shadow-amber-500/30"><Folder className="w-12 h-12 text-white" /></div>
      <p className="text-white font-black text-2xl mt-5" dir="ltr">{file.name}</p>
      <p className="text-zinc-400 text-sm mt-1">مجلد • آخر تعديل {file.modified}</p>
      <div className="grid grid-cols-3 gap-3 mt-7 w-full max-w-md">
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4"><p className="text-2xl font-black text-white mono">{count}</p><p className="text-zinc-500 text-[11px] mt-0.5">ملف</p></div>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4"><p className="text-2xl font-black text-white mono">{s.folders}</p><p className="text-zinc-500 text-[11px] mt-0.5">مجلد فرعي</p></div>
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4"><p className="text-2xl font-black text-amber-400 mono">{s.total}</p><p className="text-zinc-500 text-[11px] mt-0.5">الحجم الكلي</p></div>
      </div>
      <div className="w-full max-w-md mt-5">
        <div className="flex justify-between text-[11px] text-zinc-500 mb-1.5"><span>توزيع الأنواع</span><span>صور 62% • فيديو 21% • أخرى 17%</span></div>
        <div className="h-2.5 rounded-full overflow-hidden flex"><span className="bg-violet-500" style={{ width: '62%' }} /><span className="bg-pink-500" style={{ width: '21%' }} /><span className="bg-zinc-600" style={{ width: '17%' }} /></div>
      </div>
      <p className="text-zinc-600 text-[11px] mt-6 flex items-center gap-1.5"><Eye className="w-3.5 h-3.5" /> تم حساب الحجم في 0.08 ثانية دون فتح المجلد</p>
    </div>
  );
}
