"use strict";

// Contract tests for electron/settings.cjs — persistence, sanitization and
// deep-merge behavior of the shared settings store.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createSettingsStore, DEFAULTS, sanitize, deepMerge } = require("../electron/settings.cjs");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fastlock-settings-"));
}

test("starts from defaults when no file exists", () => {
  const store = createSettingsStore(tmpDir());
  assert.deepStrictEqual(store.get(), sanitize(null));
  assert.strictEqual(store.get().theme, "dark");
  assert.strictEqual(store.get().lang, "ar");
  assert.strictEqual(store.get().closeBehavior, "tray");
  assert.strictEqual(store.get().floating.theme, "glass");
});

test("set() deep-merges nested floating patches", () => {
  const store = createSettingsStore(tmpDir());
  store.set({ floating: { opacity: 0.7 } });
  assert.strictEqual(store.get().floating.opacity, 0.7);
  assert.strictEqual(store.get().floating.theme, "glass", "sibling keys survive a nested patch");
  store.set({ lang: "en" });
  assert.strictEqual(store.get().lang, "en");
  assert.strictEqual(store.get().floating.opacity, 0.7, "top-level patch keeps nested state");
});

test("sanitize rejects unknown keys and invalid enum values", () => {
  const s = sanitize({ theme: "neon", evil: 1, lang: "fr", floating: { theme: "rainbow", opacity: 99, junk: true } });
  assert.strictEqual(s.theme, "dark", "bad enum falls back to default");
  assert.strictEqual(s.lang, "ar");
  assert.strictEqual(s.floating.theme, "glass");
  assert.strictEqual(s.floating.opacity, 1, "opacity clamps to the valid range");
  assert.ok(!("evil" in s), "unknown top-level keys are dropped");
  assert.ok(!("junk" in s.floating), "unknown nested keys are dropped");
});

test("sanitize validates floating bounds and per-type sizes", () => {
  const s = sanitize({
    floating: {
      bounds: { x: 10.6, y: -4.2 },
      sizes: {
        image: { width: 500, height: 400 },
        text: { width: 10, height: 10 },      // too small → dropped
        video: { width: "big", height: 100 }, // bad type → dropped
      },
    },
  });
  assert.deepStrictEqual(s.floating.bounds, { x: 11, y: -4 });
  assert.deepStrictEqual(s.floating.sizes.image, { width: 500, height: 400 });
  assert.ok(!("text" in s.floating.sizes));
  assert.ok(!("video" in s.floating.sizes));
  assert.strictEqual(sanitize({ floating: { bounds: { x: "a", y: 1 } } }).floating.bounds, null);
});

test("persists to disk and survives a reload", () => {
  const dir = tmpDir();
  const a = createSettingsStore(dir);
  a.set({ accent: "cyan", globalHotkey: "Ctrl+Shift+P" });
  const b = createSettingsStore(dir); // fresh instance reads the file
  assert.strictEqual(b.get().accent, "cyan");
  assert.strictEqual(b.get().globalHotkey, "Ctrl+Shift+P");
});

test("onChange subscribers are notified and can unsubscribe", () => {
  const store = createSettingsStore(tmpDir());
  let hits = 0;
  const off = store.onChange(() => { hits++; });
  store.set({ theme: "light" });
  assert.strictEqual(hits, 1);
  off();
  store.set({ theme: "dark" });
  assert.strictEqual(hits, 1, "unsubscribed listeners stop firing");
});

test("reset() restores defaults and replace() validates imports", () => {
  const store = createSettingsStore(tmpDir());
  store.set({ theme: "light", lang: "en", floating: { opacity: 0.5 } });
  store.reset();
  assert.deepStrictEqual(store.get(), sanitize(null));
  store.replace({ theme: "solar", lang: "en", extra: true });
  assert.strictEqual(store.get().theme, "dark");
  assert.strictEqual(store.get().lang, "en");
});

test("deepMerge keeps types honest", () => {
  const out = deepMerge({ a: 1, nested: { x: 1, y: 2 } }, { a: "bad", nested: { x: 5 } });
  assert.strictEqual(out.a, 1, "type mismatch keeps the base value");
  assert.deepStrictEqual(out.nested, { x: 5, y: 2 });
});
