import { useEffect, useState } from "react";
import {
  X, Monitor, Palette, Plug, ShieldCheck, RefreshCw, Info, ScrollText,
  Download, Upload, RotateCcw, Trash2, Copy,
} from "lucide-react";
import { t } from "../i18n";
import type { Prefs } from "../theme";

const ACCENTS = [
  ["violet", "#7c3aed"], ["blue", "#2563eb"], ["emerald", "#059669"],
  ["rose", "#e11d48"], ["amber", "#d97706"], ["teal", "#0d9488"],
] as const;

const FLOAT_THEMES = ["glass", "minimal", "neon", "sepia", "matte"] as const;

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white/[.04] border border-white/10 overflow-hidden">
      <h3 className="flex items-center gap-2 px-4 py-3 bg-white/[.04] border-b border-white/10 text-white font-bold text-sm">
        {icon} {title}
      </h3>
      <div className="p-4 space-y-4">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 justify-between">
      <div className="min-w-0">
        <p className="text-sm text-zinc-200">{label}</p>
        {hint && <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)}
      className={`w-11 h-6 rounded-full relative transition ${on ? "bg-emerald-500" : "bg-zinc-600"}`}
      role="switch" aria-checked={on}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${on ? "right-5.5" : "right-0.5"}`}
        style={{ right: on ? "22px" : "2px" }} />
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl bg-black/30 border border-white/10 p-1 gap-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${value === v ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-white"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsScreen({
  prefs, setPrefs, onToast, onClose,
}: {
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => Promise<void>;
  onToast: (m: string) => void;
  onClose: () => void;
}) {
  const fl = window.fastlock;
  const [log, setLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [ctxOn, setCtxOn] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");

  useEffect(() => {
    fl.contextMenu.status().then(setCtxOn).catch(() => {});
  }, [fl]);

  const toggleCtx = async () => {
    const next = !ctxOn;
    const r = await fl.contextMenu.set(next);
    if (r.ok) { setCtxOn(next); onToast(next ? t("ctxAdded") : t("ctxRemoved")); }
    else onToast(r.error || t("ctxFailed"));
  };

  const doExport = async () => {
    const p = await fl.settingsExport();
    if (p) onToast(`${t("exportedTo")}: ${p}`);
  };
  const doImport = async () => {
    const r = await fl.settingsImport();
    if (r && (r as any).error) onToast(t("importFailed"));
    else if (r) { onToast(t("imported")); await setPrefs({}); }
  };
  const doReset = async () => {
    await fl.settingsReset();
    await setPrefs({});
    onToast(t("resetDone"));
  };
  const doClearRecents = async () => {
    await fl.clearRecents();
    onToast(t("cleared"));
  };
  const doClearSession = async () => {
    try {
      localStorage.removeItem("fastlock.pins");
      localStorage.removeItem("fastlock.lastFile");
      onToast(t("cleared"));
    } catch { /* ignore */ }
  };
  const doUpdate = async () => {
    setUpdateMsg(t("checkingUpdates"));
    const r = await fl.checkUpdates();
    if (r.status === "latest") setUpdateMsg(`${t("upToDate")} (${r.version})`);
    else if (r.status === "dev") setUpdateMsg(t("devMode"));
    else if (r.status === "downloaded") setUpdateMsg(`${t("updateDownloaded")} ${r.version}`);
    else if (r.status === "later") setUpdateMsg(t("updateLater"));
    else if (r.status === "installing") setUpdateMsg("");
    else setUpdateMsg(t("updateFailed"));
  };
  const loadLog = async () => {
    try { setLog(await fl.logTail(150)); } catch { setLog([]); }
    setShowLog((v) => !v);
  };
  const copyLog = () => {
    navigator.clipboard.writeText(log.join("\n")).then(() => onToast(t("logCopied"))).catch(() => {});
  };

  return (
    <div className="flex-1 min-w-0 overflow-auto p-6" dir="rtl">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <h2 className="text-white font-black text-xl">{t("settingsTitle")}</h2>
          <button onClick={onClose} className="mr-auto p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white transition">
            <X className="w-4 h-4" />
          </button>
        </div>

        <Section icon={<Monitor className="w-4 h-4 text-violet-400" />} title={t("general")}>
          <Row label={t("closeBehavior")}>
            <Segmented value={prefs.closeBehavior || "tray"} onChange={(v) => setPrefs({ closeBehavior: v })}
              options={[["tray", t("closeTray")], ["hide", t("closeHide")], ["quit", t("closeQuit")]]} />
          </Row>
          <Row label={t("spacePreview")} hint={t("spacePreviewHint")}>
            <Toggle on={prefs.spacePreview !== false} onChange={(v) => setPrefs({ spacePreview: v })} />
          </Row>
          <Row label={t("startup")} hint="">
            <Toggle on={!!prefs.startup} onChange={(v) => setPrefs({ startup: v })} />
          </Row>
          <Row label={t("focusMode")} hint="">
            <Toggle on={!!prefs.focusMode} onChange={(v) => setPrefs({ focusMode: v })} />
          </Row>
        </Section>

        <Section icon={<Palette className="w-4 h-4 text-pink-400" />} title={t("appearance")}>
          <Row label={t("themeMode")}>
            <div className="flex gap-2">
              <Segmented value={prefs.theme || "dark"} onChange={(v) => setPrefs({ theme: v })}
                options={[["dark", t("themeDark")], ["light", t("themeLight")], ["auto", t("themeAuto")]]} />
            </div>
          </Row>
          <Row label={t("accentColor")}>
            <div className="flex gap-2">
              {ACCENTS.map(([id, color]) => (
                <button key={id} onClick={() => setPrefs({ accent: id })}
                  className={`w-7 h-7 rounded-full border-2 transition ${prefs.accent === id || (!prefs.accent && id === "violet") ? "border-white scale-110" : "border-transparent"}`}
                  style={{ background: color }} title={id} />
              ))}
            </div>
          </Row>
          <Row label={t("floatTheme")} hint="">
            <div className="flex gap-1.5 flex-wrap justify-end max-w-xs">
              {FLOAT_THEMES.map((ft) => (
                <button key={ft} onClick={() => setPrefs({ floatTheme: ft })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${prefs.floatTheme === ft || (!prefs.floatTheme && ft === "glass") ? "bg-violet-600 border-violet-400/50 text-white" : "bg-white/5 border-white/10 text-zinc-400 hover:bg-white/10"}`}>
                  {t("float" + ft.charAt(0).toUpperCase() + ft.slice(1))}
                </button>
              ))}
            </div>
          </Row>
          <Row label={t("language")}>
            <Segmented value={prefs.lang || "ar"} onChange={(v) => setPrefs({ lang: v })}
              options={[["ar", "العربية"], ["en", "English"]]} />
          </Row>
        </Section>

        <Section icon={<Plug className="w-4 h-4 text-sky-400" />} title={t("integration")}>
          <Row label={t("contextMenu")} hint="">
            <Toggle on={ctxOn} onChange={toggleCtx} />
          </Row>
          <Row label={t("resetDefaults")} hint={t("resetHint")}>
            <button onClick={() => fl.openDefaultApps()}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition">
              {t("enable")}
            </button>
          </Row>
        </Section>

        <Section icon={<ShieldCheck className="w-4 h-4 text-emerald-400" />} title={t("privacy")}>
          <Row label={t("clearRecents")}>
            <button onClick={doClearRecents} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 text-red-300 text-xs font-bold transition">
              <Trash2 className="w-3.5 h-3.5" /> {t("clearRecents")}
            </button>
          </Row>
          <Row label={t("clearSession")}>
            <button onClick={doClearSession} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 text-red-300 text-xs font-bold transition">
              <Trash2 className="w-3.5 h-3.5" /> {t("clearSession")}
            </button>
          </Row>
          <Row label={t("exportSettings")} hint="">
            <div className="flex gap-2">
              <button onClick={doExport} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition">
                <Download className="w-3.5 h-3.5" /> {t("exportSettings")}
              </button>
              <button onClick={doImport} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition">
                <Upload className="w-3.5 h-3.5" /> {t("importSettings")}
              </button>
              <button onClick={doReset} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-300 text-xs font-bold transition">
                <RotateCcw className="w-3.5 h-3.5" /> {t("resetSettings")}
              </button>
            </div>
          </Row>
        </Section>

        <Section icon={<RefreshCw className="w-4 h-4 text-amber-400" />} title={t("updatesSection")}>
          <Row label={t("checkUpdates")} hint={updateMsg || undefined}>
            <button onClick={doUpdate} className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition">
              {t("checkNow")}
            </button>
          </Row>
        </Section>

        <Section icon={<ScrollText className="w-4 h-4 text-zinc-400" />} title={t("diagnostics")}>
          <Row label={t("logTitle")} hint={showLog ? undefined : undefined}>
            <div className="flex gap-2">
              <button onClick={loadLog} className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition">
                {showLog ? "—" : t("logTitle")}
              </button>
              {showLog && log.length > 0 && (
                <button onClick={copyLog} className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition">
                  <Copy className="w-3.5 h-3.5" /> {t("copyLog")}
                </button>
              )}
            </div>
          </Row>
          {showLog && (
            <pre className="bg-black/40 rounded-xl p-3 text-[10px] leading-4 text-zinc-400 overflow-auto max-h-64 mono" dir="ltr">
              {log.join("\n") || "(empty)"}
            </pre>
          )}
        </Section>

        <Section icon={<Info className="w-4 h-4 text-violet-400" />} title={t("about")}>
          <div className="text-center py-2">
            <p className="text-white font-black text-lg">ALG-FASTLOCK</p>
            <p className="text-zinc-400 text-xs mt-1">{t("aboutText")}</p>
            <p className="text-zinc-500 text-[11px] mt-2 mono" dir="ltr">
              {t("version")} {window.fastlock && (window as any).__version ? (window as any).__version : "1.3.0"}
            </p>
          </div>
        </Section>
      </div>
    </div>
  );
}
