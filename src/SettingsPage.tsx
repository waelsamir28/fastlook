import { useEffect, useState } from "react";
import {
  X, Settings as SettingsIcon, Palette, MousePointer2, Plug, RefreshCw,
  ShieldCheck, Info, Download, Upload, Trash2, Copy, ExternalLink, Check,
} from "lucide-react";
import { useApp } from "./settings";

type SectionId = "general" | "appearance" | "behavior" | "windows" | "updates" | "privacy" | "about";
type LogEntry = { t: string; source: string; message: string; stack?: string };

const SECTIONS: { id: SectionId; labelKey: Parameters<ReturnType<typeof useApp>["t"]>[0]; icon: React.ReactNode }[] = [
  { id: "general", labelKey: "set.general", icon: <SettingsIcon className="w-4 h-4" /> },
  { id: "appearance", labelKey: "set.appearance", icon: <Palette className="w-4 h-4" /> },
  { id: "behavior", labelKey: "set.behavior", icon: <MousePointer2 className="w-4 h-4" /> },
  { id: "windows", labelKey: "set.windows", icon: <Plug className="w-4 h-4" /> },
  { id: "updates", labelKey: "set.updates", icon: <RefreshCw className="w-4 h-4" /> },
  { id: "privacy", labelKey: "set.privacy", icon: <ShieldCheck className="w-4 h-4" /> },
  { id: "about", labelKey: "set.about", icon: <Info className="w-4 h-4" /> },
];

const ACCENTS = [
  { id: "violet", color: "#7c3aed" },
  { id: "blue", color: "#2563eb" },
  { id: "green", color: "#16a34a" },
  { id: "amber", color: "#d97706" },
  { id: "rose", color: "#e11d48" },
  { id: "cyan", color: "#0891b2" },
] as const;

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-3.5 border-b border-white/10 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-zinc-100">{title}</p>
        {desc && <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">{desc}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      role="switch"
      aria-checked={on}
      className={`w-11 h-6 rounded-full relative transition ${on ? "bg-violet-600" : "bg-zinc-700"}`}
    >
      <span
        className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all"
        style={{ insetInlineStart: on ? 22 : 2 }}
      />
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange }: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-xl bg-white/5 border border-white/10 p-1 gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${value === o.id ? "bg-violet-600 text-white" : "text-zinc-400 hover:text-zinc-200 hover:bg-white/5"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsPage({ onClose, toast }: { onClose: () => void; toast: (m: string) => void }) {
  const { s, set, t } = useApp();
  const [section, setSection] = useState<SectionId>("general");
  const [hotkeyInput, setHotkeyInput] = useState(s.globalHotkey);
  const [ctxOn, setCtxOn] = useState(false);
  const [log, setLog] = useState<LogEntry[] | null>(null);
  const [meta, setMeta] = useState<{ version: string; hotkey: string | null }>({ version: "—", hotkey: null });

  const fl = () => window.fastlock;

  useEffect(() => {
    fl().settingsGet().then((r) => setMeta({ version: r.version, hotkey: r.hotkey })).catch(() => {});
    fl().contextMenu.status().then(setCtxOn).catch(() => {});
  }, []);

  useEffect(() => {
    if (section === "privacy") {
      fl().logGet().then((r) => setLog(r.entries)).catch(() => setLog([]));
    }
  }, [section]);

  const applyHotkey = async () => {
    const combo = hotkeyInput.trim();
    if (!combo) return;
    try {
      const r = await fl().settingsSet({ globalHotkey: combo });
      if (r.hotkey === combo) toast(t("set.hotkeyOk", { k: combo }));
      else toast(t("set.hotkeyFail", { k: combo }));
      setMeta((m) => ({ ...m, hotkey: r.hotkey }));
    } catch {
      toast(t("set.hotkeyFail", { k: combo }));
    }
  };

  const toggleContext = async () => {
    const next = !ctxOn;
    const r = await fl().contextMenu.set(next);
    if (r.ok) {
      setCtxOn(next);
      toast(next ? t("toast.ctxOn") : t("toast.ctxOff"));
    } else toast(r.error || t("toast.ctxOff"));
  };

  const checkUpdates = async () => {
    toast(t("toast.updChecking"));
    const r = await fl().checkUpdates();
    if (r.status === "latest") toast(t("toast.updLatest", { v: r.version || "" }));
    else if (r.status === "dev") toast(t("toast.updDev"));
    else if (r.status === "downloaded") toast(t("toast.updDownloaded", { v: r.version || "" }));
    else if (r.status === "later") toast(t("toast.updLater"));
    else if (r.status === "portable") toast(t("toast.updDev"));
    else if (r.status === "installing") { /* restarting */ }
    else toast(t("toast.updFail"));
  };

  const clearKind = async (mainKinds: string[], locals: string[], label: string) => {
    try {
      if (mainKinds.length) await fl().privacyClear(mainKinds);
      for (const k of locals) localStorage.removeItem(k);
      window.dispatchEvent(new Event("fastlock:data-changed"));
      toast(t("set.cleared", { what: label }));
      if (mainKinds.includes("logs")) setLog([]);
    } catch (e: any) {
      toast(t("toast.openFail", { msg: e?.message || String(e) }));
    }
  };

  const privacyRows: { id: string; labelKey: Parameters<typeof t>[0]; main: string[]; locals: string[] }[] = [
    { id: "recents", labelKey: "set.privacyRecents", main: ["recents"], locals: [] },
    { id: "pins", labelKey: "set.privacyPins", main: [], locals: ["fastlock.pins"] },
    { id: "session", labelKey: "set.privacySession", main: [], locals: ["fastlock.lastFile"] },
    { id: "floating", labelKey: "set.privacyFloating", main: ["floating"], locals: [] },
    { id: "thumbs", labelKey: "set.privacyThumbs", main: ["thumbs"], locals: [] },
    { id: "logs", labelKey: "set.privacyLogs", main: ["logs"], locals: [] },
  ];

  const clearEverything = () => {
    void clearKind(
      ["recents", "thumbs", "logs", "floating"],
      ["fastlock.pins", "fastlock.lastFile"],
      t("set.clearAll"),
    );
  };

  const exportSettings = async () => {
    try {
      const p = await fl().settingsExport();
      if (p) toast(t("set.exported", { path: p }));
    } catch (e: any) {
      toast(t("set.importFail", { msg: e?.message || String(e) }));
    }
  };

  const importSettings = async () => {
    try {
      const r = await fl().settingsImport();
      if (r.canceled) return;
      if (r.error) toast(t("set.importFail", { msg: r.error }));
      else toast(t("set.imported"));
    } catch (e: any) {
      toast(t("set.importFail", { msg: e?.message || String(e) }));
    }
  };

  const copyReport = async () => {
    try {
      const r = await fl().logGet();
      const lines = [
        "ALG-FASTLOCK error report",
        `version: ${r.version}  platform: ${r.platform}/${r.arch}`,
        `time: ${new Date().toISOString()}`,
        `theme: ${s.theme}  accent: ${s.accent}  lang: ${s.lang}  hotkey: ${s.globalHotkey}`,
        "--- errors ---",
        ...r.entries.map((e) => `[${e.t}] ${e.source}: ${e.message}${e.stack ? `\n${e.stack}` : ""}`),
      ];
      const ok = await fl().copyText(lines.join("\n"));
      toast(ok ? t("set.reportCopied") : t("toast.copyFail"));
    } catch {
      toast(t("toast.copyFail"));
    }
  };

  const resetAll = async () => {
    const next = await fl().settingsReset();
    setHotkeyInput(next.globalHotkey);
    toast(t("set.resetDone"));
  };

  return (
    <div className="flex-1 min-w-0 flex bg-[var(--bg)]">
      {/* section nav */}
      <nav className="w-52 shrink-0 border-e border-white/10 bg-zinc-900/40 p-3 flex flex-col gap-1 overflow-auto">
        <p className="px-2 pb-2 text-zinc-400 font-black text-[11px] flex items-center gap-1.5">
          <SettingsIcon className="w-3.5 h-3.5" /> {t("set.title")}
        </p>
        {SECTIONS.map((sec) => (
          <button
            key={sec.id}
            onClick={() => setSection(sec.id)}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition text-start ${section === sec.id ? "bg-violet-600 text-white font-bold shadow-lg shadow-violet-600/25" : "text-zinc-300 hover:bg-white/5"}`}
          >
            {sec.icon}
            {t(sec.labelKey)}
          </button>
        ))}
        <button
          onClick={onClose}
          className="mt-auto flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-zinc-400 hover:bg-white/5 hover:text-white transition"
        >
          <X className="w-4 h-4" /> {t("set.close")}
        </button>
      </nav>

      {/* content */}
      <main className="flex-1 min-w-0 overflow-auto p-6">
        <div className="max-w-2xl">
          <h1 className="text-xl font-black text-zinc-100 mb-1 flex items-center gap-2">
            {SECTIONS.find((x) => x.id === section) && <span className="text-violet-400">{SECTIONS.find((x) => x.id === section)!.icon}</span>}
            {t(SECTIONS.find((x) => x.id === section)!.labelKey)}
          </h1>
          <div className="h-px bg-white/10 mb-4" />

          {section === "general" && (
            <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
              <Row title={t("set.language")}>
                <Segmented
                  value={s.lang}
                  onChange={(lang) => set({ lang })}
                  options={[
                    { id: "ar" as const, label: t("set.lang.ar") },
                    { id: "en" as const, label: t("set.lang.en") },
                  ]}
                />
              </Row>
              <Row title={t("set.hotkey")} desc={t("set.hotkeyHint")}>
                <div className="flex items-center gap-2">
                  <input
                    value={hotkeyInput}
                    onChange={(e) => setHotkeyInput(e.target.value)}
                    dir="ltr"
                    className="w-40 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs mono text-white outline-none focus:border-violet-400 text-center"
                    spellCheck={false}
                  />
                  <button
                    onClick={applyHotkey}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition"
                  >
                    {t("set.hotkeyApply")}
                  </button>
                </div>
              </Row>
              <Row title={t("set.startAtLogin")}>
                <Toggle on={s.startAtLogin} onChange={(v) => set({ startAtLogin: v })} />
              </Row>
            </div>
          )}

          {section === "appearance" && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
                <Row title={t("set.theme")}>
                  <Segmented
                    value={s.theme}
                    onChange={(theme) => set({ theme })}
                    options={[
                      { id: "dark" as const, label: t("set.theme.dark") },
                      { id: "light" as const, label: t("set.theme.light") },
                      { id: "system" as const, label: t("set.theme.system") },
                    ]}
                  />
                </Row>
                <Row title={t("set.accent")}>
                  <div className="flex items-center gap-2">
                    {ACCENTS.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => set({ accent: a.id })}
                        title={t(`set.accent.${a.id}` as Parameters<typeof t>[0])}
                        className={`w-7 h-7 rounded-full transition ${s.accent === a.id ? "ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-110" : "hover:scale-110"}`}
                        style={{ background: a.color }}
                      />
                    ))}
                  </div>
                </Row>
                <Row title={t("set.floatingTheme")}>
                  <Segmented
                    value={s.floating.theme}
                    onChange={(theme) => set({ floating: { theme } })}
                    options={[
                      { id: "glass" as const, label: t("set.float.glass") },
                      { id: "minimal" as const, label: t("set.float.minimal") },
                      { id: "neon" as const, label: t("set.float.neon") },
                      { id: "paper" as const, label: t("set.float.paper") },
                      { id: "matte" as const, label: t("set.float.matte") },
                    ]}
                  />
                </Row>
              </div>
            </div>
          )}

          {section === "behavior" && (
            <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
              <Row title={t("set.closeBehavior")}>
                <Segmented
                  value={s.closeBehavior}
                  onChange={(closeBehavior) => set({ closeBehavior })}
                  options={[
                    { id: "tray" as const, label: t("set.close.tray") },
                    { id: "hide" as const, label: t("set.close.hide") },
                    { id: "quit" as const, label: t("set.close.quit") },
                  ]}
                />
              </Row>
              <Row title={t("set.thumbs")}>
                <Toggle on={s.thumbCache} onChange={(v) => set({ thumbCache: v })} />
              </Row>
            </div>
          )}

          {section === "windows" && (
            <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
              <Row title={t("set.contextMenu")}>
                <Toggle on={ctxOn} onChange={toggleContext} />
              </Row>
              <Row title={t("set.resetDefaults")} desc={t("toast.resetDefaults")}>
                <button
                  onClick={() => { void fl().openDefaultApps().then(() => toast(t("toast.resetDefaults"))); }}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
                >
                  {t("set.resetDefaults")}
                </button>
              </Row>
            </div>
          )}

          {section === "updates" && (
            <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
              <Row title={t("set.currentVersion")} desc={`v${meta.version}`}>
                <button
                  onClick={checkUpdates}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> {t("set.checkUpdates")}
                </button>
              </Row>
            </div>
          )}

          {section === "privacy" && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-zinc-900/50 border border-white/10 px-4">
                {privacyRows.map((row) => (
                  <Row key={row.id} title={t(row.labelKey)}>
                    <button
                      onClick={() => clearKind(row.main, row.locals, t(row.labelKey))}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-400/30 text-red-300 text-xs font-bold transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> {t("set.clear")}
                    </button>
                  </Row>
                ))}
                <Row title={t("set.clearAll")}>
                  <button
                    onClick={clearEverything}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> {t("set.clearAll")}
                  </button>
                </Row>
              </div>

              <div className="rounded-2xl bg-zinc-900/50 border border-white/10 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <p className="text-sm font-bold text-zinc-100 flex-1">{t("set.errorsTitle")}</p>
                  <button
                    onClick={copyReport}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
                  >
                    <Copy className="w-3.5 h-3.5" /> {t("set.copyReport")}
                  </button>
                </div>
                {log === null ? (
                  <p className="text-xs text-zinc-500">…</p>
                ) : log.length === 0 ? (
                  <p className="text-xs text-zinc-500 flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400" /> {t("set.errorsEmpty")}</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-auto" dir="ltr">
                    {log.slice(0, 30).map((e, i) => (
                      <div key={i} className="rounded-lg bg-red-500/10 border border-red-400/20 px-3 py-2">
                        <p className="text-[11px] text-red-300 mono truncate" title={e.message}>
                          [{e.t.slice(0, 19)}] {e.source}: {e.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={exportSettings}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" /> {t("set.export")}
                </button>
                <button
                  onClick={importSettings}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
                >
                  <Upload className="w-3.5 h-3.5" /> {t("set.import")}
                </button>
                <button
                  onClick={resetAll}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> {t("set.reset")}
                </button>
              </div>
            </div>
          )}

          {section === "about" && (
            <div className="rounded-2xl bg-zinc-900/50 border border-white/10 p-5">
              <div className="flex items-center gap-3 mb-4">
                <span className="w-12 h-12 rounded-2xl bg-violet-600 flex items-center justify-center shadow-lg shadow-violet-600/40">
                  <SettingsIcon className="w-6 h-6 text-white" />
                </span>
                <div>
                  <p className="font-black text-white">ALG-FASTLOCK</p>
                  <p className="text-xs text-zinc-400">{t("app.tagline")} — v{meta.version}</p>
                </div>
              </div>
              <p className="text-sm text-zinc-300 leading-relaxed mb-2">{t("set.aboutText")}</p>
              <p className="text-xs text-zinc-500 leading-relaxed mb-4">{t("set.aboutTech")}</p>
              <button
                onClick={() => void fl().openExternal("https://github.com/waelsamir28/fastlook")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" /> {t("set.openRepo")}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
