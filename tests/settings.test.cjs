"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const settings = require("../electron/settings.cjs");
const logger = require("../electron/logger.cjs");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fastlook-settings-"));
}

test("settings: defaults + set + persist across instances + reset", () => {
  settings._resetCache();
  const dir = tmpDir();
  assert.equal(settings.get(dir, "closeBehavior"), "tray");
  assert.equal(settings.get(dir, "theme"), "dark");
  assert.equal(settings.get(dir, "lang"), "ar");

  settings.set(dir, { closeBehavior: "quit", accent: "rose", lang: "en", floatOpacity: 0.8 });
  assert.equal(settings.get(dir, "closeBehavior"), "quit");
  assert.equal(settings.get(dir, "floatOpacity"), 0.8);
  assert.ok(fs.existsSync(path.join(dir, "settings.json")));

  // a fresh store (cache cleared) reloads the same values from disk
  settings._resetCache();
  assert.equal(settings.get(dir, "closeBehavior"), "quit");
  assert.equal(settings.get(dir, "lang"), "en");

  settings.reset(dir);
  assert.equal(settings.get(dir, "closeBehavior"), "tray");
  assert.equal(settings.get(dir, "lang"), "ar");
  settings._resetCache();
});

test("settings: ignores unknown keys and invalid values", () => {
  settings._resetCache();
  const dir = tmpDir();
  settings.set(dir, { closeBehavior: "explode", theme: "neon", unknownKey: 42, accent: "rose" });
  assert.equal(settings.get(dir, "closeBehavior"), "tray");
  assert.equal(settings.get(dir, "theme"), "dark");
  assert.equal(settings.get(dir, "unknownKey"), undefined);
  assert.equal(settings.get(dir, "accent"), "rose");
  settings._resetCache();
});

test("settings: export/import round-trip + rejects invalid JSON", () => {
  settings._resetCache();
  const dirA = tmpDir();
  const dirB = tmpDir();
  settings.set(dirA, { theme: "light", floatTheme: "neon", startup: true });
  const json = settings.exportTo(dirA);
  assert.ok(JSON.parse(json).theme === "light");

  settings.importFrom(dirB, json);
  assert.equal(settings.get(dirB, "theme"), "light");
  assert.equal(settings.get(dirB, "floatTheme"), "neon");
  assert.equal(settings.get(dirB, "startup"), true);

  assert.throws(() => settings.importFrom(dirB, "{not json"));
  assert.throws(() => settings.importFrom(dirB, '"just a string"'));
  settings._resetCache();
});

test("logger: records levels to file + ring tail + rotation", () => {
  const dir = tmpDir();
  logger.init(dir);
  const file = path.join(dir, "logs", "app.log");
  for (let i = 0; i < 20; i++) logger.log("info", `rotation-test-entry-${i}`);
  const lines = logger.tail(100);
  assert.ok(lines.length >= 20);
  assert.ok(lines.every((l) => l.includes("[info]")));
  assert.ok(fs.existsSync(file));

  logger.log("error", "boom");
  assert.ok(logger.tail(1)[0].includes("[error]"));
  assert.ok(logger.tail(1)[0].includes("boom"));

  // fake a >1MB log to force rotation on the next write
  fs.writeFileSync(file, "x".repeat(1024 * 1024 + 10));
  logger.log("info", "after-rotate");
  assert.ok(fs.readFileSync(file, "utf-8").includes("after-rotate"));
  assert.ok(!fs.readFileSync(file, "utf-8").includes("x".repeat(1000)));
});
