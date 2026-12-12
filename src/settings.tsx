import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { translate, type Lang, type MsgKey } from "./i18n";

export type FloatingSettings = {
  theme: "glass" | "minimal" | "neon" | "paper" | "matte";
  opacity: number;
  pin: boolean;
  bounds: { x: number; y: number } | null;
  sizes: Record<string, { width: number; height: number }>;
};

export type AppSettings = {
  theme: "dark" | "light" | "system";
  accent: "violet" | "blue" | "green" | "amber" | "rose" | "cyan";
  lang: Lang;
  closeBehavior: "tray" | "hide" | "quit";
  startAtLogin: boolean;
  globalHotkey: string;
  thumbCache: boolean;
  floating: FloatingSettings;
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  accent: "violet",
  lang: "ar",
  closeBehavior: "tray",
  startAtLogin: false,
  globalHotkey: "Ctrl+Alt+Space",
  thumbCache: true,
  floating: { theme: "glass", opacity: 1, pin: true, bounds: null, sizes: {} },
};

type SettingsPatch = Partial<Omit<AppSettings, "floating">> & { floating?: Partial<FloatingSettings> };
type Ctx = {
  s: AppSettings;
  set: (patch: SettingsPatch) => void;
  t: (key: MsgKey, vars?: Record<string, string | number>) => string;
};

const SettingsCtx = createContext<Ctx | null>(null);

function bridge() {
  return window.fastlock;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Load once, then follow main-process pushes (other windows change settings).
  useEffect(() => {
    let alive = true;
    let off: (() => void) | undefined;
    try {
      bridge().settingsGet()
        .then((r) => { if (alive && r?.settings) setS(r.settings); })
        .catch(() => {});
      off = bridge().onSettings((next) => { if (alive) setS(next); });
    } catch { /* browser mode */ }
    return () => { alive = false; off?.(); };
  }, []);

  const set = useCallback((patch: SettingsPatch) => {
    // Optimistic local merge, then reconcile with the authoritative store.
    setS((prev) => ({
      ...prev,
      ...patch,
      floating: patch.floating ? { ...prev.floating, ...patch.floating } : prev.floating,
    }));
    try {
      bridge().settingsSet(patch)
        .then((r) => { if (r?.settings) setS(r.settings); })
        .catch(() => {});
    } catch { /* browser mode */ }
  }, []);

  // Apply theme / accent / direction to the document root.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const resolved = s.theme === "system"
        ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
        : s.theme;
      root.dataset.theme = resolved;
      root.dataset.accent = s.accent;
      root.lang = s.lang;
      root.dir = s.lang === "ar" ? "rtl" : "ltr";
    };
    apply();
    if (s.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [s.theme, s.accent, s.lang]);

  const t = useCallback(
    (key: MsgKey, vars?: Record<string, string | number>) => translate(s.lang, key, vars),
    [s.lang],
  );

  const value = useMemo(() => ({ s, set, t }), [s, set, t]);
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>;
}

export function useApp(): Ctx {
  const ctx = useContext(SettingsCtx);
  if (!ctx) throw new Error("useApp must be used inside SettingsProvider");
  return ctx;
}
