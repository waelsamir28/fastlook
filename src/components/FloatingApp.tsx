import { useCallback, useEffect, useState } from "react";
import {
  X, Pin, PinOff, ChevronLeft, ChevronRight, Minus, Plus, Image as ImageIcon,
  FileText, Music, Film, Folder, Code2, Archive, File, FileSpreadsheet, Presentation,
} from "lucide-react";
import { fastlockUrl, formatBytes, typeOfFile, TYPE_LABEL, type VFile, type FileType } from "../data";
import { t, getLang } from "../i18n";

type FloatPayload = { path: string; siblings: string[] };
type ThemeId = "glass" | "minimal" | "neon" | "sepia" | "matte";

const THEME_ORDER: ThemeId[] = ["glass", "minimal", "neon", "sepia", "matte"];

function glyphFor(type: FileType, ext?: string) {
  const cls = "w-8 h-8";
  if (type === "image") return <ImageIcon className={cls} />;
  if (type === "video") return <Film className={cls} />;
  if (type === "audio") return <Music className={cls} />;
  if (type === "archive") return <Archive className={cls} />;
  if (type === "code") return <Code2 className={cls} />;
  if (type === "pdf") return <FileText className={cls} />;
  if (type === "office") {
    if (ext === "XLSX") return <FileSpreadsheet className={cls} />;
    if (ext === "PPTX") return <Presentation className={cls} />;
    return <FileText className={cls} />;
  }
  if (type === "folder") return <Folder className={cls} />;
  return <File className={cls} />;
}

async function buildVFile(p: string): Promise<VFile> {
  const fl = window.fastlock;
  const info = await fl.stat(p);
  const type = typeOfFile(info.ext);
  const v: VFile = {
    id: p,
    name: info.name,
    ext: info.ext,
    type,
    size: formatBytes(info.sizeBytes),
    sizeBytes: info.sizeBytes,
    modified: info.modified,
  };
  if (type === "image" || type === "pdf" || type === "video" || type === "audio") v.src = fastlockUrl(p);
  if (type === "code" || type === "text") v.text = await fl.readText(p);
  return v;
}

export default function FloatingApp() {
  const fl = window.fastlock;
  const [file, setFile] = useState<VFile | null>(null);
  const [theme, setTheme] = useState<ThemeId>("glass");
  const [pin, setPin] = useState(true);
  const [opacity, setOpacity] = useState(0.97);
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [, forceRender] = useState(0);

  const load = useCallback(async (payload: FloatPayload) => {
    setBusy(true);
    try {
      const v = await buildVFile(payload.path);
      setFile(v);
      setZoom(100);
    } catch {
      setFile(null);
    } finally {
      setBusy(false);
    }
  }, []);

  // initial settings + events from main
  useEffect(() => {
    let alive = true;
    fl.settingsGet().then((s) => {
      if (!alive) return;
      setTheme((s.floatTheme as ThemeId) || "glass");
      setPin(!!s.floatPin);
      setOpacity(Number(s.floatOpacity) || 0.97);
      forceRender((n) => n + 1);
    }).catch(() => {});
    fl.onFloatOpen((payload) => load(payload));
    fl.onSettingsChanged((s: any) => {
      if (!alive || !s) return;
      if (s.floatTheme) setTheme(s.floatTheme);
      if (typeof s.floatPin === "boolean") setPin(s.floatPin);
      if (s.floatOpacity) setOpacity(Number(s.floatOpacity));
      forceRender((n) => n + 1);
    });
    return () => { alive = false; };
  }, [fl, load]);

  const navigate = useCallback(async (dir: "prev" | "next") => {
    if (!file) return;
    try {
      const next = await fl.floatNavigate(file.id, dir);
      if (next) await load(next);
    } catch { /* ignore */ }
  }, [file, fl, load]);

  // keyboard: arrows navigate, Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { fl.closeFloating(); return; }
      if (e.key === "ArrowLeft") { e.preventDefault(); navigate("prev"); }
      if (e.key === "ArrowRight") { e.preventDefault(); navigate("next"); }
      if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(300, z + 25));
      if (e.key === "-") setZoom((z) => Math.max(25, z - 25));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, fl]);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    const p = fl.getPathForFile(f);
    if (p) await load({ path: p, siblings: [] });
  };

  const cycleTheme = () => {
    const i = THEME_ORDER.indexOf(theme);
    const next = THEME_ORDER[(i + 1) % THEME_ORDER.length];
    setTheme(next);
    fl.settingsSet({ floatTheme: next });
  };
  const togglePin = () => {
    const next = !pin;
    setPin(next);
    fl.floatPin(next);
  };
  const setOp = (v: number) => {
    setOpacity(v);
    fl.floatOpacity(v);
  };

  const body = () => {
    if (busy) return <p className="float-body text-sm opacity-70 p-6 text-center">{t("checking")}</p>;
    if (!file) {
      return (
        <div className="float-body flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center opacity-80">
          <ImageIcon className="w-10 h-10 opacity-60" />
          <p className="text-sm">{t("floatEmpty")}</p>
        </div>
      );
    }
    if (file.type === "image" && file.src) {
      return (
        <div className="float-body flex-1 overflow-auto flex items-center justify-center p-3 bg-black/40">
          <img src={file.src} alt={file.name} style={{ transform: `scale(${zoom / 100})` }}
            className="max-w-full max-h-full object-contain rounded transition-transform" />
        </div>
      );
    }
    if ((file.type === "video" || file.type === "audio") && file.src) {
      return (
        <div className="float-body flex-1 flex flex-col items-center justify-center p-3 bg-black/50">
          {file.type === "video"
            ? <video src={file.src} controls autoPlay className="max-w-full max-h-full rounded" />
            : <audio src={file.src} controls autoPlay className="w-full" />}
        </div>
      );
    }
    if (file.type === "pdf" && file.src) {
      return <iframe src={file.src} title={file.name} className="float-body flex-1 w-full border-0 bg-white" />;
    }
    if ((file.type === "text" || file.type === "code") && file.text !== undefined) {
      return (
        <pre className="float-body flex-1 overflow-auto p-3 text-[11px] leading-5 mono whitespace-pre-wrap break-all"
          style={{ fontFamily: "JetBrains Mono, monospace" }}>
          {file.text.slice(0, 200000)}
        </pre>
      );
    }
    return (
      <div className="float-body flex-1 flex flex-col items-center justify-center gap-2 p-6 text-center">
        <div className="text-white/80">{glyphFor(file.type, file.ext)}</div>
        <p className="text-sm font-bold break-all" dir="ltr">{file.name}</p>
        <p className="text-xs opacity-70">{TYPE_LABEL[file.type]} • {file.size}</p>
        <button onClick={() => fl.openDefault(file.id)}
          className="float-accent mt-2 px-3 py-1.5 rounded-lg border border-white/20 text-xs hover:bg-white/10 transition">
          {t("openDefault")}
        </button>
      </div>
    );
  };

  return (
    <div
      data-theme-root
      className={`h-screen w-screen flex flex-col float-theme-${theme} overflow-hidden select-none`}
      style={{ fontFamily: "Cairo, sans-serif" }}
      onDragOver={(e) => { e.preventDefault(); }}
      onDrop={onDrop}
      dir={getLang() === "ar" ? "rtl" : "ltr"}
    >
      {/* drag chrome */}
      <div className="float-chrome shrink-0 flex items-center gap-2 px-3 py-2">
        <span className="w-6 h-6 rounded-md bg-white/10 flex items-center justify-center float-accent">
          <ImageIcon className="w-3.5 h-3.5" />
        </span>
        <span className="text-[11px] font-bold truncate flex-1" dir="ltr">{file ? file.name : t("floatTitle")}</span>
        <button onClick={cycleTheme} title="Theme" className="float-no-drag p-1 rounded hover:bg-white/10 text-[10px] px-1.5 border border-white/15">
          {theme}
        </button>
        <button onClick={togglePin} title={t("pinFloat")}
          className={`float-no-drag p-1 rounded hover:bg-white/10 ${pin ? "float-accent text-emerald-300" : ""}`}>
          {pin ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
        </button>
        <button onClick={() => fl.closeFloating()} title={t("closeFloat")}
          className="float-no-drag p-1 rounded hover:bg-red-500/60 text-white/80">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {body()}

      {/* footer: nav + opacity */}
      <div className="float-chrome shrink-0 flex items-center gap-2 px-3 py-1.5 border-t border-white/10 text-[11px]">
        <button onClick={() => navigate("prev")} className="float-no-drag p-1 rounded hover:bg-white/10"><ChevronLeft className="w-4 h-4" /></button>
        <button onClick={() => navigate("next")} className="float-no-drag p-1 rounded hover:bg-white/10"><ChevronRight className="w-4 h-4" /></button>
        {file && <span className="truncate opacity-70" dir="ltr">{file.size}</span>}
        <div className="ml-auto flex items-center gap-1.5 float-no-drag">
          <button onClick={() => setOp(Math.max(0.4, opacity - 0.08))} className="p-1 rounded hover:bg-white/10"><Minus className="w-3 h-3" /></button>
          <input type="range" min={40} max={100} value={Math.round(opacity * 100)}
            onChange={(e) => setOp(Number(e.target.value) / 100)}
            className="w-16 h-1 accent-violet-500" title={t("opacity")} />
          <button onClick={() => setOp(Math.min(1, opacity + 0.08))} className="p-1 rounded hover:bg-white/10"><Plus className="w-3 h-3" /></button>
        </div>
      </div>
    </div>
  );
}
