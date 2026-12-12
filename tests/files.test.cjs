"use strict";

// Contract tests for electron/files.cjs — the fastlock:// protocol handler and
// bounded FS reads. Guards: double-decoded paths (literal % in filenames),
// single-range streaming, MIME allowlist and directory/absolute-path checks.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { text } = require("node:stream/consumers");

const files = require("../electron/files.cjs");

function request(url, { method = "GET", headers = {} } = {}) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { url, method, headers: { get: (k) => map.get(String(k).toLowerCase()) ?? null }, signal: undefined };
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fastlock-files-"));
const jpeg = path.join(dir, "a 50%.jpg");
fs.writeFileSync(jpeg, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]));
const percentName = path.join(dir, "p%20q.jpg");
fs.writeFileSync(percentName, "literal percent");
const png = path.join(dir, "pic.png");
fs.writeFileSync(png, "PNGDATA");

test("serves an image with the right MIME type and bytes", async () => {
  const res = await files.handleFastlock(request(`fastlock://open?path=${encodeURIComponent(jpeg)}`));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get("Content-Type"), "image/jpeg");
  assert.strictEqual(res.headers.get("X-Content-Type-Options"), "nosniff");
  const buf = Buffer.from(await res.arrayBuffer());
  assert.deepStrictEqual([...buf], [0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
});

test("a literal % in the filename is not double-decoded", async () => {
  const res = await files.handleFastlock(request(`fastlock://open?path=${encodeURIComponent(percentName)}`));
  assert.strictEqual(res.status, 200, "must open p%20q.jpg, not the p q.jpg that double-decoding yields");
  assert.strictEqual(await text(res.body), "literal percent");
});

test("honours a single byte range for media seeking", async () => {
  const res = await files.handleFastlock(
    request(`fastlock://open?path=${encodeURIComponent(jpeg)}`, { headers: { Range: "bytes=1-3" } }),
  );
  assert.strictEqual(res.status, 206);
  assert.strictEqual(res.headers.get("Content-Range"), `bytes 1-3/6`);
  assert.strictEqual(res.headers.get("Content-Length"), "3");
  assert.deepStrictEqual([...Buffer.from(await res.arrayBuffer())], [0xd8, 0xff, 0xe0]);
});

test("HEAD returns headers without a body", async () => {
  const res = await files.handleFastlock(
    request(`fastlock://open?path=${encodeURIComponent(png)}`, { method: "HEAD" }),
  );
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get("Content-Length"), "7");
  assert.strictEqual(res.body, null);
});

test("rejects non-allowlisted, missing, relative and directory paths", async () => {
  const html = path.join(dir, "page.html");
  fs.writeFileSync(html, "<script>alert(1)</script>");
  const folderPng = path.join(dir, "folder.png");
  fs.mkdirSync(folderPng);
  const cases = [
    [`fastlock://open?path=${encodeURIComponent(html)}`, 415],
    [`fastlock://open?path=${encodeURIComponent(path.join(dir, "nope.png"))}`, 404],
    [`fastlock://open?path=${encodeURIComponent(folderPng)}`, 404],
    [`fastlock://open?path=${encodeURIComponent(dir)}`, 415],
    ["fastlock://open?path=relative.png", 404],
    ["fastlock://other?path=" + encodeURIComponent(png), 404],
    ["http://open?path=" + encodeURIComponent(png), 404],
  ];
  for (const [url, expected] of cases) {
    const res = await files.handleFastlock(request(url));
    assert.strictEqual(res.status, expected, url);
  }
});

test("readText is bounded and detects UTF-16 BOM", async () => {
  const utf16 = path.join(dir, "bom.txt");
  fs.writeFileSync(utf16, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("مرحبا", "utf16le")]));
  assert.strictEqual(await files.readText(utf16), "مرحبا");

  const big = path.join(dir, "big.txt");
  fs.writeFileSync(big, "x".repeat(1024));
  assert.strictEqual(await files.readText(big), "x".repeat(1024));
});

test("readDir returns sorted FileInfo entries", async () => {
  const entries = await files.readDir(dir);
  const names = entries.map((e) => e.name);
  assert.ok(names.includes("pic.png"));
  assert.ok(names.includes("bom.txt"));
  // directories sort before files
  const firstFileIdx = entries.findIndex((e) => !e.isDir);
  assert.ok(entries.slice(0, firstFileIdx).every((e) => e.isDir));
  assert.ok(entries.findIndex((e) => e.name === "folder.png") < firstFileIdx);
  const pic = entries.find((e) => e.name === "pic.png");
  assert.strictEqual(pic.ext, "PNG");
  assert.strictEqual(pic.sizeBytes, 7);
  assert.strictEqual(typeof pic.modified, "string");
});
