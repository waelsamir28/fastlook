/* Preference cache + document theme application.
   Settings live in the main process (settings.json); we mirror them in
   localStorage so both windows (main + floating) paint the right theme
   instantly on boot, then refresh from IPC. */
import { setLang, type Lang } from "./i18n";

export interface Prefs {
  closeBehavior?: "tray" | "hide" | "quit";
  theme?: "dark" | "light" | "auto";
  accent?: string;
  floatTheme?: string;
  floatPin?: boolean;
  floatOpacity?: number;
  floatPos?: { x: number; y: number; w: number; h: number } | null;
  spacePreview?: boolean;
  startup?: boolean;
  lang?: Lang;
  focusMode?: boolean;
}

const KEY = "fastlock.prefs";

export function cachedPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

function resolveTheme(mode?: string): "dark" | "light" {
  if (mode === "auto") {
    try {
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    } catch {
      return "dark";
    }
  }
  return mode === "light" ? "light" : "dark";
}

export function applyPrefsNow(p: Prefs) {
  try {
    document.documentElement.dataset.theme = resolveTheme(p.theme);
    document.documentElement.dataset.accent = p.accent || "violet";
    setLang((p.lang as Lang) || "ar");
  } catch { /* ignore */ }
}

/** Merge + persist + apply. */
export function applyPrefs(patch: Partial<Prefs>): Prefs {
  const all: Prefs = { ...cachedPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* ignore */ }
  applyPrefsNow(all);
  return all;
}

/** Follow the OS accent when theme=auto. */
export function watchAutoTheme() {
  try {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", () => {
      if (cachedPrefs().theme === "auto") applyPrefsNow(cachedPrefs());
    });
  } catch { /* ignore */ }
}
