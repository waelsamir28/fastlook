"use strict";

// ---------------------------------------------------------------------------
// Persistent app settings (userData/settings.json) — shared between the main
// process (tray/close behavior, floating window, space hook) and the renderer
// (theme, accent, language) through IPC.
// ---------------------------------------------------------------------------
const fs = require("fs");
const path = require("path");

const DEFAULTS = {
  closeBehavior: "tray", // tray | hide | quit
  theme: "dark", // dark | light | auto
  accent: "violet", // violet | blue | emerald | rose | amber | teal
  floatTheme: "glass", // glass | minimal | neon | sepia | matte
  floatPin: true,
  floatOpacity: 0.97,
  floatPos: null, // {x, y, w, h}
  spacePreview: true, // global Space-bar quick preview (Explorer)
  startup: false, // run when Windows starts
  lang: "ar", // ar | en
};

let file = null;
let fileDir = null;
let cache = null;
let cacheDir = null;

function storePath(userDataDir) {
  if (!file || fileDir !== userDataDir) {
    file = path.join(userDataDir, "settings.json");
    fileDir = userDataDir;
  }
  return file;
}

function load(userDataDir) {
  if (cache && cacheDir === userDataDir) return cache;
  try {
    const raw = fs.readFileSync(storePath(userDataDir), "utf-8");
    cache = { ...DEFAULTS, ...(JSON.parse(raw) || {}) };
  } catch {
    cache = { ...DEFAULTS };
  }
  cacheDir = userDataDir;
  return cache;
}

function get(userDataDir, key) {
  const s = load(userDataDir);
  return key === undefined ? { ...s } : s[key];
}

const ENUMS = {
  closeBehavior: ["tray", "hide", "quit"],
  theme: ["dark", "light", "auto"],
  accent: ["violet", "blue", "emerald", "rose", "amber", "teal"],
  floatTheme: ["glass", "minimal", "neon", "sepia", "matte"],
  lang: ["ar", "en"],
};

function validValue(k, v) {
  if (k in ENUMS) return ENUMS[k].includes(v);
  const def = DEFAULTS[k];
  if (typeof def === "boolean") return typeof v === "boolean";
  if (typeof def === "number") {
    if (typeof v !== "number" || !Number.isFinite(v)) return false;
    if (k === "floatOpacity") return v >= 0.4 && v <= 1;
    return true;
  }
  if (def === null) return v === null || (typeof v === "object" && v !== null);
  return true;
}

function set(userDataDir, patch) {
  const s = load(userDataDir);
  for (const [k, v] of Object.entries(patch || {})) {
    if (k in DEFAULTS && validValue(k, v)) s[k] = v;
  }
  try {
    fs.writeFileSync(storePath(userDataDir), JSON.stringify(s, null, 2));
  } catch { /* ignore */ }
  return { ...s };
}

function reset(userDataDir) {
  cache = { ...DEFAULTS };
  cacheDir = userDataDir;
  try {
    fs.writeFileSync(storePath(userDataDir), JSON.stringify(cache, null, 2));
  } catch { /* ignore */ }
  return { ...cache };
}

/** Reads settings from an arbitrary JSON string (import). */
function importFrom(userDataDir, json) {
  const data = JSON.parse(json);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("invalid settings file");
  return set(userDataDir, data);
}

function exportTo(userDataDir) {
  return JSON.stringify(load(userDataDir), null, 2);
}

/** Test helper: forget cached state (so temp dirs can be swapped). */
function _resetCache() {
  cache = null;
  cacheDir = null;
  file = null;
  fileDir = null;
}

module.exports = { DEFAULTS, load, get, set, reset, importFrom, exportTo, _resetCache };
