"use strict";

// Bilingual dictionary parity (item 11): English must cover every Arabic key
// and no message may be empty.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTs(relPath) {
  const file = path.join(__dirname, "..", relPath);
  const source = fs.readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: file,
  });
  const mod = { exports: {} };
  const wrapper = new Function("require", "module", "exports", outputText);
  wrapper(require, mod, mod.exports);
  return mod.exports;
}

const { ar, en, translate } = loadTs("src/i18n.ts");

test("English covers every Arabic key", () => {
  const missing = Object.keys(ar).filter((k) => !(k in en));
  assert.deepStrictEqual(missing, [], `missing en translations: ${missing.join(", ")}`);
});

test("no message is empty and no extra English keys exist", () => {
  for (const [k, v] of Object.entries(ar)) assert.ok(String(v).trim().length > 0, `ar.${k} empty`);
  for (const [k, v] of Object.entries(en)) assert.ok(String(v).trim().length > 0, `en.${k} empty`);
  const extra = Object.keys(en).filter((k) => !(k in ar));
  assert.deepStrictEqual(extra, [], `en has keys unknown to ar: ${extra.join(", ")}`);
});

test("translate picks the language and substitutes {tokens}", () => {
  assert.strictEqual(translate("ar", "nav.openFile"), "فتح ملف");
  assert.strictEqual(translate("en", "nav.openFile"), "Open file");
  assert.strictEqual(
    translate("en", "folder.count", { n: 3, total: 9 }),
    "3 of 9 items shown",
  );
  assert.strictEqual(
    translate("ar", "arch.extracted", { n: 5 }),
    "تم استخراج 5 عنصر",
  );
});
