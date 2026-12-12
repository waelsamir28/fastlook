"use strict";

// Regression tests for src/navigation.ts and src/data.ts — the old crumbsOf()
// recursed on the unchanged full path and blew the stack for any nested path
// (Windows drive, UNC share, POSIX), crashing the folder view on open.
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
  // Same realm as the test: a vm sandbox would give objects another
  // Object.prototype and deepStrictEqual would fail on identity.
  const wrapper = new Function("require", "module", "exports", outputText);
  wrapper(require, mod, mod.exports);
  return mod.exports;
}

const { crumbsOf, parentOf } = loadTs("src/navigation.ts");
const { typeOfFile, formatBytes } = loadTs("src/data.ts");

test("crumbsOf keeps the drive root as one crumb", () => {
  assert.deepStrictEqual(crumbsOf("C:\\"), [{ name: "C:", path: "C:\\" }]);
});

test("crumbsOf walks a nested Windows path without recursing", () => {
  assert.deepStrictEqual(crumbsOf("C:\\Users\\USER\\Downloads"), [
    { name: "C:", path: "C:\\" },
    { name: "Users", path: "C:\\Users" },
    { name: "USER", path: "C:\\Users\\USER" },
    { name: "Downloads", path: "C:\\Users\\USER\\Downloads" },
  ]);
});

test("crumbsOf handles UNC shares", () => {
  assert.deepStrictEqual(crumbsOf("\\\\nas\\docs\\folder"), [
    { name: "\\\\nas\\docs", path: "\\\\nas\\docs\\" },
    { name: "folder", path: "\\\\nas\\docs\\folder" },
  ]);
});

test("crumbsOf handles POSIX paths", () => {
  assert.deepStrictEqual(crumbsOf("/home/user"), [
    { name: "/", path: "/" },
    { name: "home", path: "/home" },
    { name: "user", path: "/home/user" },
  ]);
});

test("parentOf climbs every path shape", () => {
  assert.strictEqual(parentOf("C:\\Users\\me\\file.txt"), "C:\\Users\\me");
  assert.strictEqual(parentOf("C:\\file.txt"), "C:\\");
  assert.strictEqual(parentOf("C:\\"), "");
  // Trailing separator on purpose: "C:"-style bare paths mean "current dir".
  assert.strictEqual(parentOf("\\\\nas\\docs\\a.txt"), "\\\\nas\\docs\\");
  assert.strictEqual(parentOf("/home/user/x.txt"), "/home/user");
  assert.strictEqual(parentOf("/"), "");
});

test("typeOfFile classifies SVG as an image (double classifier bug)", () => {
  assert.strictEqual(typeOfFile("logo.svg"), "image");
  assert.strictEqual(typeOfFile("photo.png"), "image");
  assert.strictEqual(typeOfFile("app.zip"), "archive");
  assert.strictEqual(typeOfFile("report.docx"), "office");
  assert.strictEqual(typeOfFile("main.ts"), "code");
  assert.strictEqual(typeOfFile("readme.md"), "text");
  assert.strictEqual(typeOfFile("mystery.bin"), "unknown");
});

test("formatBytes renders sane sizes", () => {
  assert.strictEqual(formatBytes(0), "0 B");
  assert.strictEqual(formatBytes(1536), "1.5 KB");
  assert.strictEqual(formatBytes(undefined), "—");
});
