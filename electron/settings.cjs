"use strict";

// Central settings store (userData/settings.json) shared by the main process,
// the main window and the floating preview window. Every change is pushed to
// all renderers so themes / language / behavior stay in sync everywhere.
const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = {
  theme: "dark",            // dark | light | system
  accent: "violet",         // violet | blue | green | amber | rose | cyan
  lang: "ar",               // ar | en
  closeBehavior: "tray",    // tray | hide | quit
  startAtLogin: false,
  globalHotkey: "Ctrl+Alt+Space",
  thumbCache: true,
  floating: {
    theme: "glass",         // glass | minimal | neon | paper | matte
    opacity: 1,             // 0.35 .. 1
    pin: true,
    bounds: null,           // { x, y } shared position
    sizes: {},              // { [fileType]: { width, height } }
  },
};

const ENUMS = {
  theme: ["dark", "light", "system"],
  accent: ["violet", "blue", "green", "amber", "rose", "cyan"],
  lang: ["ar", "en"],
  closeBehavior: ["tray", "hide", "quit"],
  "floating.theme": ["glass", "minimal", "neon", "paper", "matte"],
};

/** Deep merge where both sides are plain objects; otherwise the patch wins
 *  when types are compatible (or the base was null). Unknown keys are NOT
 *  dropped here — sanitize() controls the final shape. */
function deepMerge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    const b = out[k];
    if (b && typeof b === "object" && !Array.isArray(b) && v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = deepMerge(b, v);
    } else if (b === null || typeof v === typeof b) {
      out[k] = v;
    } else if (b === undefined && (v === null || typeof v === "object")) {
      out[k] = v;
    }
  }
  return out;
}

/** Keep only known keys and coerce every value onto the documented shape. */
function sanitize(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const s = {};
  for (const key of Object.keys(DEFAULTS)) {
    const base = DEFAULTS[key];
    const v = src[key];
    if (base && typeof base === "object" && !Array.isArray(base)) {
      const merged = {};
      for (const fk of Object.keys(base)) {
        const fv = v && typeof v === "object" ? v[fk] : undefined;
        merged[fk] = base[fk] && typeof base[fk] === "object" && !Array.isArray(base[fk])
          ? deepMerge(base[fk], fv && typeof fv === "object" ? fv : {})
          : (fv === undefined ? base[fk] : fv);
      }
      s[key] = merged;
    } else {
      s[key] = v === undefined ? base : v;
    }
  }
  // enums → fall back to the default when invalid
  for (const [key, allowed] of Object.entries(ENUMS)) {
    const parts = key.split(".");
    let node = s;
    let def = DEFAULTS;
    for (const part of parts) {
      node = node[part];
      def = def && def[part];
    }
    if (!allowed.includes(node)) {
      let parent = s;
      for (let i = 0; i < parts.length - 1; i++) parent = parent[parts[i]];
      parent[parts.at(-1)] = def;
    }
  }
  s.startAtLogin = !!s.startAtLogin;
  s.thumbCache = !!s.thumbCache;
  s.globalHotkey = typeof s.globalHotkey === "string" && s.globalHotkey.trim() ? s.globalHotkey.trim() : DEFAULTS.globalHotkey;
  const f = s.floating;
  f.opacity = Math.min(1, Math.max(0.35, Number(f.opacity) || 1));
  f.pin = !!f.pin;
  f.bounds = f.bounds && Number.isFinite(f.bounds.x) && Number.isFinite(f.bounds.y)
    ? { x: Math.round(f.bounds.x), y: Math.round(f.bounds.y) } : null;
  const sizes = {};
  if (f.sizes && typeof f.sizes === "object") {
    for (const [type, dim] of Object.entries(f.sizes)) {
      if (dim && Number.isFinite(dim.width) && Number.isFinite(dim.height) && dim.width >= 240 && dim.height >= 180) {
        sizes[type] = { width: Math.round(dim.width), height: Math.round(dim.height) };
      }
    }
  }
  f.sizes = sizes;
  return s;
}

function createSettingsStore(dataDir) {
  const file = path.join(dataDir, "settings.json");
  let settings = sanitize(readFileSettings());

  function readFileSettings() {
    try {
      return JSON.parse(fs.readFileSync(file, "utf-8"));
    } catch {
      return null;
    }
  }
  function persist() {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(settings, null, 2), "utf-8");
    } catch { /* disk full / readonly — keep running with in-memory state */ }
  }

  const listeners = new Set();
  const notify = () => {
    for (const fn of listeners) {
      try { fn(settings); } catch { /* subscriber gone */ }
    }
  };

  return {
    get: () => settings,
    /** Deep-merge a patch, persist, notify every subscriber. */
    set(patch) {
      settings = sanitize(deepMerge(settings, patch && typeof patch === "object" ? patch : {}));
      persist();
      notify();
      return settings;
    },
    /** Replace wholesale (import / reset) after validation. */
    replace(next) {
      settings = sanitize(next);
      persist();
      notify();
      return settings;
    },
    reset() {
      return this.replace(DEFAULTS);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    defaults: () => sanitize(null),
    file,
  };
}

module.exports = { createSettingsStore, DEFAULTS, sanitize, deepMerge };
