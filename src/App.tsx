import { useCallback, useEffect, useRef, useState } from 'react';
import {
  X, Minus, Square, Pin, PinOff, ExternalLink, Share2, Copy, ChevronLeft, ChevronRight,
  Search, Wifi, Volume2, Battery, Bell, Folder, FileText, Image as ImageIcon, Film, Music,
  Archive, Code2, Zap, Settings, Power, Info, Check, ChevronUp, LayoutGrid, Clock3,
  HardDrive, Monitor, Trash2, Globe, Play, Keyboard, Sparkles, ShieldCheck
} from 'lucide-react';
import { FILES, TYPE_LABEL, type VFile } from './data';
import { CodeViewer, ImageViewer, PdfViewer, OfficeViewer, MediaViewer, ArchiveViewer, FolderViewer } from './components/Viewers';

function FileIcon({ file, size = 'md' }: { file: VFile; size?: 'sm' | 'md' | 'lg' }) {
  const dims = size === 'lg' ? 'w-14 h-14 rounded-2xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-11 h-11 rounded-xl';
  const iconCls = size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  const Icon = file.type === 'folder' ? Folder : file.type === 'image' || file.type === 'design' ? ImageIcon : file.type === 'video' ? Film : file.type === 'audio' ? Music : file.type === 'archive' ? Archive : file.type === 'code' || file.type === 'text' ? Code2 : FileText;
  return (
    <div className={`${dims} ${file.bg} flex flex-col items-center justify-center shadow-lg shrink-0 relative overflow-hidden`}>
      <div className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
      <Icon className={`${iconCls} text-white relative`} strokeWidth={2.2} />
      {size !== 'sm' && <span className="relative text-[8px] font-black text-white/95 tracking-wide mt-0.5">{file.ext}</span>}
    </div>
  );
}

export default function App() {
  const [selectedId, setSelectedId] = useState('f1');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pinned, setPinned] = useState(true);
  const [dark, setDark] = useState(true);
  const [startup, setStartup] = useState(true);
  const [trayOpen, setTrayOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [explorerMin, setExplorerMin] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [clock, setClock] = useState(new Date());
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const [showHint, setShowHint] = useState(true);
  const dragRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selected = FILES.find(f => f.id === selectedId) || FILES[0];
  const selectedIdx = FILES.findIndex(f => f.id === selectedId);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => { const t = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(t); }, []);

  const navigate = useCallback((dir: number) => {
    const next = (selectedIdx + dir + FILES.length) % FILES.length;
    setSelectedId(FILES[next].id);
  }, [selectedIdx]);

  const openDefault = useCallback(() => {
    showToast(`تم فتح ${selected.name} بالبرنامج الافتراضي`);
    setPreviewOpen(false);
  }, [selected, showToast]);

  /* Global keyboard hook — simulates Windows Global Keyboard Hook */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPreviewOpen(o => !o);
        setShowHint(false);
      } else if (e.key === 'Escape') {
        if (trayOpen) setTrayOpen(false);
        else if (startOpen) setStartOpen(false);
        else setPreviewOpen(false);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault(); navigate(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault(); navigate(-1);
      } else if (e.key === 'Enter') {
        if (previewOpen) openDefault();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate, previewOpen, openDefault, trayOpen, startOpen]);

  const onHeaderMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = previewRef.current?.getBoundingClientRect();
    const base = pos ?? (rect ? { x: rect.left, y: rect.top } : { x: 0, y: 0 });
    if (!pos && rect) setPos({ x: rect.left, y: rect.top });
    setDragging(true);
    dragRef.current = { dx: e.clientX - base.x, dy: e.clientY - base.y };
  };
  useEffect(() => {
    if (!dragging) return;
    const move = (e: MouseEvent) => setPos({ x: e.clientX - dragRef.current.dx, y: e.clientY - dragRef.current.dy });
    const up = () => setDragging(false);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, [dragging]);

  const fmtTime = clock.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  const fmtDate = clock.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });

  const renderViewer = () => {
    switch (selected.type) {
      case 'image': case 'design': return <ImageViewer file={selected} />;
      case 'pdf': return <PdfViewer file={selected} />;
      case 'office': return <OfficeViewer file={selected} />;
      case 'video': case 'audio': return <MediaViewer file={selected} />;
      case 'archive': return <ArchiveViewer file={selected} />;
      case 'code': case 'text': return <CodeViewer file={selected} />;
      case 'folder': return <FolderViewer file={selected} />;
      default: return <div className="p-8 text-white">غير مدعوم</div>;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden relative select-none bg-[#0b1220]" style={{ fontFamily: 'Cairo, sans-serif' }}>
      {/* Wallpaper */}
      <div className="absolute inset-0">
        <img src="https://images.pexels.com/photos/939726/pexels-photo-939726.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200" className="w-full h-full object-cover" alt="" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
      </div>

      {/* Desktop icons */}
      <div className="absolute top-4 left-4 flex flex-col gap-1 z-10">
        {[
          { name: 'هذا الكمبيوتر', icon: Monitor, bg: 'bg-sky-500' },
          { name: 'سلة المحذوفات', icon: Trash2, bg: 'bg-zinc-500' },
          { name: 'المتصفح', icon: Globe, bg: 'bg-blue-600' },
          { name: 'ALG-FASTLOCK', icon: Zap, bg: 'bg-violet-600', action: () => setTrayOpen(true) },
        ].map(d => (
          <button key={d.name} onClick={() => d.action ? d.action() : showToast(`تم فتح ${d.name}`)} className="w-[92px] py-3 rounded-xl hover:bg-white/15 backdrop-blur-sm flex flex-col items-center gap-1.5 group">
            <span className={`w-11 h-11 rounded-xl ${d.bg} flex items-center justify-center shadow-lg group-hover:scale-110 transition`}><d.icon className="w-6 h-6 text-white" /></span>
            <span className="text-[11px] text-white font-semibold drop-shadow-[0_1px_2px_rgba(0,0,0,.9)] text-center leading-tight">{d.name}</span>
          </button>
        ))}
      </div>

      {/* Hint card */}
      {showHint && !previewOpen && (
        <div className="absolute bottom-20 left-4 z-30 max-w-[300px] rounded-2xl bg-zinc-900/85 backdrop-blur-2xl border border-white/15 shadow-2xl p-4 slide-up">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-violet-600/40"><Zap className="w-5 h-5 text-white" /></span>
            <div>
              <p className="text-white font-bold text-sm">ALG-FASTLOCK يعمل في الخلفية</p>
              <p className="text-zinc-400 text-xs leading-relaxed mt-1">حدّد أي ملف ثم اضغط <kbd className="px-1.5 py-0.5 rounded bg-white/15 text-white font-bold text-[10px] mono">Space</kbd> لمعاينته فوراً. الأسهم للتنقل، <kbd className="px-1.5 py-0.5 rounded bg-white/15 text-white font-bold text-[10px] mono">Esc</kbd> للإغلاق.</p>
              <button onClick={() => setShowHint(false)} className="mt-3 text-xs px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold transition">فهمت، جرّب الآن</button>
            </div>
            <button onClick={() => setShowHint(false)} className="text-zinc-500 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {/* Explorer window */}
      {explorerOpen && !explorerMin && (
        <div className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[min(860px,94vw)] h-[min(560px,78vh)] z-20 rounded-2xl overflow-hidden shadow-[0_30px_80px_rgba(0,0,0,.55)] border border-white/25 bg-[#f3f3f3]/95 backdrop-blur-2xl flex flex-col fade-in">
          {/* Title bar */}
          <div className="flex items-center gap-2 px-3 py-2 bg-white/70 border-b border-zinc-200">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#ff5f57]" /><span className="w-3 h-3 rounded-full bg-[#febc2e]" /><span className="w-3 h-3 rounded-full bg-[#28c840]" />
            </div>
            <div className="flex items-center gap-2 mr-3">
              <Folder className="w-4 h-4 text-amber-500" />
              <span className="text-xs font-bold text-zinc-700">المستندات — Projects</span>
            </div>
            <div className="mr-auto flex items-center gap-1">
              <button onClick={() => setExplorerMin(true)} className="p-1.5 rounded-md hover:bg-zinc-200 text-zinc-600"><Minus className="w-4 h-4" /></button>
              <button className="p-1.5 rounded-md hover:bg-zinc-200 text-zinc-600"><Square className="w-3.5 h-3.5" /></button>
              <button onClick={() => setExplorerOpen(false)} className="p-1.5 rounded-md hover:bg-red-500 hover:text-white text-zinc-600"><X className="w-4 h-4" /></button>
            </div>
          </div>
          {/* Address bar */}
          <div className="flex items-center gap-2 px-3 py-2 bg-white/50 border-b border-zinc-200">
            <div className="flex items-center gap-1 text-zinc-500">
              <ChevronLeft className="w-4 h-4" /><ChevronRight className="w-4 h-4 opacity-40" />
            </div>
            <div className="flex-1 flex items-center gap-1.5 bg-white border border-zinc-300 rounded-lg px-3 py-1.5 text-xs text-zinc-700 shadow-sm">
              <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
              <span>هذا الكمبيوتر</span><span className="text-zinc-300">›</span><span>المستندات</span><span className="text-zinc-300">›</span><span className="font-bold">Projects</span>
            </div>
            <div className="hidden sm:flex items-center gap-2 bg-white border border-zinc-300 rounded-lg px-3 py-1.5 text-xs text-zinc-400 w-48">
              <Search className="w-3.5 h-3.5" /><span>ابحث في Projects...</span>
            </div>
          </div>
          {/* Toolbar */}
          <div className="flex items-center gap-1 px-3 py-1.5 bg-white/40 border-b border-zinc-200 text-[11px] text-zinc-600">
            {['جديد', 'قص', 'نسخ', 'لصق', 'إعادة تسمية', 'مشاركة', 'حذف'].map(t => <button key={t} onClick={() => showToast(t)} className="px-2.5 py-1 rounded-md hover:bg-zinc-200/70 font-medium">{t}</button>)}
            <span className="mr-auto flex items-center gap-1 text-zinc-400"><LayoutGrid className="w-3.5 h-3.5" /> عرض الأيقونات</span>
          </div>
          <div className="flex flex-1 overflow-hidden">
            {/* Sidebar */}
            <div className="hidden md:flex w-44 shrink-0 bg-white/60 border-l border-zinc-200 flex-col py-3 px-2 gap-0.5 text-xs">
              <p className="px-2 pb-1.5 text-zinc-400 font-bold text-[10px]">وصول سريع</p>
              {['سطح المكتب', 'التنزيلات', 'المستندات', 'الصور', 'الموسيقى', 'الفيديو'].map((s, i) => (
                <button key={s} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-right ${i === 2 ? 'bg-zinc-900 text-white font-bold' : 'text-zinc-600 hover:bg-zinc-200/70'}`}><Folder className="w-3.5 h-3.5" />{s}</button>
              ))}
              <p className="px-2 pt-3 pb-1.5 text-zinc-400 font-bold text-[10px]">الأقراص</p>
              <div className="px-2"><div className="flex justify-between text-[10px] text-zinc-500 mb-1"><span>Windows (C:)</span><span>42 GB متاح</span></div><div className="h-1.5 rounded-full bg-zinc-200 overflow-hidden"><div className="h-full w-[68%] bg-sky-500 rounded-full" /></div></div>
            </div>
            {/* File grid */}
            <div className="flex-1 overflow-auto p-3 bg-white/30">
              <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-6 gap-1.5">
                {FILES.map(f => (
                  <button key={f.id} onClick={() => setSelectedId(f.id)} onDoubleClick={() => { setSelectedId(f.id); setPreviewOpen(true); }}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-xl border transition ${selectedId === f.id ? 'bg-sky-500/15 border-sky-400/60 shadow-sm' : 'border-transparent hover:bg-zinc-900/5'}`}>
                    <FileIcon file={f} />
                    <span className={`text-[10.5px] leading-tight text-center break-all line-clamp-2 ${selectedId === f.id ? 'text-sky-800 font-bold' : 'text-zinc-700'}`} dir="ltr">{f.name}</span>
                    <span className="text-[9px] text-zinc-400 mono">{f.size}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {/* Status bar */}
          <div className="flex items-center gap-3 px-3 py-1.5 bg-white/70 border-t border-zinc-200 text-[11px] text-zinc-500">
            <span>{FILES.length} عنصر</span><span className="text-zinc-300">|</span><span className="text-sky-700 font-bold" dir="ltr">{selected.name}</span>
            <span className="mr-auto flex items-center gap-1.5"><Keyboard className="w-3.5 h-3.5" /> اضغط Space للمعاينة الفورية</span>
          </div>
        </div>
      )}

      {/* ===== Preview Window (Borderless Mica) ===== */}
      {previewOpen && (
        <div
          ref={previewRef}
          className="fixed z-40 w-[min(880px,96vw)] h-[min(620px,88vh)] rounded-[18px] overflow-hidden shadow-[0_40px_100px_rgba(0,0,0,.7)] border border-white/20 bg-[#1c1c24]/90 backdrop-blur-2xl flex flex-col preview-in"
          style={pos ? { left: pos.x, top: pos.y } : { left: '50%', top: '47%', transform: 'translate(-50%,-50%)' }}
        >
          {/* Top bar */}
          <div onMouseDown={onHeaderMouseDown} className="flex items-center gap-3 px-4 py-2.5 bg-white/[.06] border-b border-white/10 cursor-grab active:cursor-grabbing shrink-0">
            <FileIcon file={selected} size="sm" />
            <div className="min-w-0">
              <p className="text-white font-bold text-sm truncate leading-tight" dir="ltr">{selected.name}</p>
              <p className="text-zinc-400 text-[11px] leading-tight">
                {TYPE_LABEL[selected.type]} • {selected.size}{selected.dimensions ? ` • ${selected.dimensions} px` : ''} • {selected.modified}
              </p>
            </div>
            <span className="hidden sm:flex items-center gap-1 text-[10px] px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 shrink-0"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" style={{ animation: 'pulseDot 1.2s infinite' }} /> معاينة فورية 0.08s</span>
            <div className="mr-auto flex items-center gap-1 shrink-0">
              <button onClick={() => { setPinned(p => !p); showToast(pinned ? 'إلغاء التثبيت' : 'تم التثبيت في الأعلى'); }} title="تثبيت في الأعلى" className={`p-2 rounded-lg transition ${pinned ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/40' : 'hover:bg-white/10 text-zinc-300'}`}>{pinned ? <Pin className="w-4 h-4" /> : <PinOff className="w-4 h-4" />}</button>
              <button onClick={openDefault} title="فتح بالبرنامج الافتراضي" className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"><ExternalLink className="w-4 h-4" /></button>
              <button onClick={() => showToast('تم نسخ رابط المشاركة')} title="مشاركة" className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"><Share2 className="w-4 h-4" /></button>
              <button onClick={() => showToast('تم نسخ المسار')} title="نسخ المسار" className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"><Copy className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-white/15 mx-1" />
              <button onClick={() => setPreviewOpen(false)} title="إغلاق (Esc)" className="p-2 rounded-lg hover:bg-red-500 text-zinc-300 hover:text-white transition"><X className="w-4 h-4" /></button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-hidden relative" key={selected.id}>
            <div className="absolute inset-0 fade-in">{renderViewer()}</div>
          </div>

          {/* Bottom bar */}
          <div className="flex items-center gap-2 px-4 py-2 bg-black/40 border-t border-white/10 shrink-0">
            <button onClick={() => navigate(-1)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ChevronRight className="w-4 h-4" /></button>
            <span className="text-xs text-zinc-300 mono">{selectedIdx + 1} / {FILES.length}</span>
            <button onClick={() => navigate(1)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300"><ChevronLeft className="w-4 h-4" /></button>
            <div className="hidden md:flex items-center gap-1.5 mr-3 text-[10px] text-zinc-500">
              <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 mono">Space</kbd> إغلاق
              <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 mono">Esc</kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 mono">↑↓</kbd> تنقل
              <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 mono">Enter</kbd> فتح
            </div>
            <span className="mr-auto text-[11px] text-zinc-400 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> ALG-FASTLOCK • .NET 8 • Mica</span>
          </div>
        </div>
      )}

      {/* Start menu */}
      {startOpen && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-40 w-[min(560px,94vw)] rounded-2xl bg-zinc-900/85 backdrop-blur-2xl border border-white/15 shadow-2xl p-5 slide-up">
          <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2.5 text-zinc-400 text-sm mb-5"><Search className="w-4 h-4" /> ابحث عن التطبيقات والملفات...</div>
          <p className="text-zinc-400 text-xs font-bold mb-3">مثبّتة</p>
          <div className="grid grid-cols-4 gap-2">
            {[
              { n: 'ALG-FASTLOCK', i: Zap, bg: 'bg-violet-600', hot: true },
              { n: 'المستكشف', i: Folder, bg: 'bg-amber-500' },
              { n: 'المتصفح', i: Globe, bg: 'bg-blue-600' },
              { n: 'الوسائط', i: Play, bg: 'bg-pink-500' },
              { n: 'الإعدادات', i: Settings, bg: 'bg-zinc-600' },
              { n: 'الصور', i: ImageIcon, bg: 'bg-emerald-500' },
              { n: 'الموسيقى', i: Music, bg: 'bg-rose-500' },
              { n: 'الأرشيف', i: Archive, bg: 'bg-yellow-600' },
            ].map(a => (
              <button key={a.n} onClick={() => { setStartOpen(false); if (a.hot) setTrayOpen(true); else showToast(`فتح ${a.n}`); }} className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-white/10 transition relative">
                <span className={`w-11 h-11 rounded-xl ${a.bg} flex items-center justify-center shadow-lg`}><a.i className="w-5 h-5 text-white" /></span>
                <span className="text-[11px] text-zinc-200 font-semibold">{a.n}</span>
                {a.hot && <span className="absolute top-2 right-2 text-[8px] px-1.5 py-0.5 rounded bg-emerald-500 text-white font-bold">يعمل</span>}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 mt-5 pt-4 border-t border-white/10">
            <span className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-white font-black text-sm">A</span>
            <div><p className="text-white text-sm font-bold">المستخدم</p><p className="text-zinc-500 text-[11px]">Windows 11 Pro</p></div>
            <button onClick={() => showToast('إعادة التشغيل...')} className="mr-auto p-2 rounded-lg hover:bg-white/10 text-zinc-300"><Power className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {/* Tray menu */}
      {trayOpen && (
        <div className="absolute bottom-16 right-3 z-40 w-[300px] rounded-2xl bg-zinc-900/90 backdrop-blur-2xl border border-white/15 shadow-2xl overflow-hidden slide-up">
          <div className="flex items-center gap-3 p-4 bg-gradient-to-l from-violet-600/30 to-transparent border-b border-white/10">
            <span className="w-11 h-11 rounded-xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40"><Zap className="w-6 h-6 text-white" /></span>
            <div>
              <p className="text-white font-black text-sm" dir="ltr">ALG-FASTLOCK</p>
              <p className="text-zinc-400 text-[11px] flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> يعمل في الخلفية • v1.0.0</p>
            </div>
          </div>
          <div className="p-2 space-y-0.5">
            {[
              { label: 'بدء التشغيل التلقائي مع ويندوز', desc: 'Run at Startup', val: startup, set: setStartup, icon: Power },
              { label: 'الوضع الليلي التلقائي', desc: 'Dark Mode (حسب النظام)', val: dark, set: setDark, icon: Clock3 },
              { label: 'تثبيت المعاينة في الأعلى', desc: 'Always on Top', val: pinned, set: setPinned, icon: Pin },
            ].map(r => (
              <button key={r.label} onClick={() => r.set(!r.val)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-right transition">
                <r.icon className="w-4 h-4 text-zinc-400 shrink-0" />
                <span className="flex-1"><span className="block text-xs text-white font-bold">{r.label}</span><span className="block text-[10px] text-zinc-500" dir="ltr">{r.desc}</span></span>
                <span className={`w-10 h-6 rounded-full p-0.5 transition ${r.val ? 'bg-violet-600' : 'bg-zinc-700'}`}><span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${r.val ? '-translate-x-4' : ''}`} /></span>
              </button>
            ))}
            <div className="h-px bg-white/10 my-1.5" />
            <button onClick={() => { setTrayOpen(false); showToast('إعدادات ALG-FASTLOCK'); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-right"><Settings className="w-4 h-4 text-zinc-400" /><span className="text-xs text-zinc-200 font-semibold">الإعدادات</span></button>
            <button onClick={() => { setTrayOpen(false); showToast('ALG-FASTLOCK v1.0.0 — .NET 8 / WPF / WinUI 3'); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-right"><Info className="w-4 h-4 text-zinc-400" /><span className="text-xs text-zinc-200 font-semibold">حول التطبيق</span></button>
            <button onClick={() => { setTrayOpen(false); showToast('تم الإغلاق — ALG-FASTLOCK في الدرج'); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-500/20 text-right"><Power className="w-4 h-4 text-red-400" /><span className="text-xs text-red-300 font-semibold">خروج</span></button>
          </div>
          <p className="px-4 py-2.5 text-[10px] text-zinc-600 border-t border-white/10 flex items-center gap-1.5"><Sparkles className="w-3 h-3" /> Hook عالمي: Space • Esc • الأسهم • Enter</p>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="absolute bottom-20 right-3 z-50 flex items-center gap-3 rounded-xl bg-zinc-900/90 backdrop-blur-2xl border border-white/15 shadow-2xl px-4 py-3 toast-in max-w-[320px]">
          <span className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center shrink-0"><Check className="w-4 h-4 text-emerald-400" /></span>
          <p className="text-xs text-white font-semibold leading-relaxed">{toast}</p>
        </div>
      )}

      {/* Taskbar */}
      <div className="absolute bottom-0 inset-x-0 z-30 h-14 bg-zinc-900/70 backdrop-blur-2xl border-t border-white/15 flex items-center px-3">
        <div className="flex-1 flex justify-center items-center gap-1.5">
          <button onClick={() => setStartOpen(o => !o)} className={`w-10 h-10 rounded-xl flex items-center justify-center transition hover:bg-white/15 ${startOpen ? 'bg-white/20' : ''}`}>
            <span className="grid grid-cols-2 gap-[3px]">{[0, 1, 2, 3].map(i => <span key={i} className="w-[7px] h-[7px] rounded-[2px] bg-sky-400" />)}</span>
          </button>
          <button onClick={() => showToast('بحث ويندوز')} className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/15 text-zinc-200"><Search className="w-5 h-5" /></button>
          <button onClick={() => { setExplorerOpen(true); setExplorerMin(false); }} className={`w-10 h-10 rounded-xl flex items-center justify-center transition hover:bg-white/15 relative ${explorerOpen && !explorerMin ? 'bg-white/15' : ''}`}>
            <Folder className="w-5 h-5 text-amber-400" />
            {explorerOpen && <span className="absolute bottom-1 w-4 h-[3px] rounded-full bg-sky-400" />}
          </button>
          <button onClick={() => showToast('Microsoft Edge')} className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/15"><Globe className="w-5 h-5 text-sky-400" /></button>
          <button onClick={() => setPreviewOpen(o => !o)} title="ALG-FASTLOCK — معاينة فورية" className={`w-10 h-10 rounded-xl flex items-center justify-center transition hover:bg-white/15 relative ${previewOpen ? 'bg-violet-600/40' : ''}`}>
            <Zap className="w-5 h-5 text-violet-400" />
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-zinc-900" />
          </button>
          <button onClick={() => showToast('المتجر')} className="w-10 h-10 rounded-xl hidden sm:flex items-center justify-center hover:bg-white/15"><LayoutGrid className="w-5 h-5 text-zinc-300" /></button>
        </div>
        {/* System tray */}
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={() => setTrayOpen(o => !o)} title="ALG-FASTLOCK — System Tray" className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition hover:bg-white/15 ${trayOpen ? 'bg-violet-600/40' : ''}`}>
            <ChevronUp className="w-3.5 h-3.5 text-zinc-300" />
            <span className="w-6 h-6 rounded-md bg-violet-600 flex items-center justify-center"><Zap className="w-3.5 h-3.5 text-white" /></span>
          </button>
          <div className="hidden sm:flex items-center gap-2 px-2 text-zinc-300">
            <Wifi className="w-4 h-4" /><Volume2 className="w-4 h-4" /><Battery className="w-4 h-4" />
          </div>
          <div className="text-left px-2 leading-tight">
            <p className="text-[11px] text-white font-bold mono">{fmtTime}</p>
            <p className="text-[10px] text-zinc-400">{fmtDate}</p>
          </div>
          <button onClick={() => showToast('لا إشعارات جديدة')} className="p-2 rounded-lg hover:bg-white/15 text-zinc-300 relative"><Bell className="w-4 h-4" /><span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500" /></button>
          <button onClick={() => showToast('إظهار سطح المكتب')} className="w-2 h-10 rounded hover:bg-white/20 border-r border-white/20" />
        </div>
      </div>

      {/* Click-away overlays */}
      {(startOpen || trayOpen) && <div className="fixed inset-0 z-[25]" onClick={() => { setStartOpen(false); setTrayOpen(false); }} />}
    </div>
  );
}
