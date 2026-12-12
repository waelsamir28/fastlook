"use strict";

// Integration tests for the archive engine (electron/archives.cjs):
// listing, extraction, integrity checks across ZIP / 7z / RAR4 / RAR5 /
// TAR.GZ / ZST / TAR.ZST — offline, via libarchive WASM + fzstd.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const archives = require("../electron/archives.cjs");

const FIX = (f) => path.join(__dirname, "fixtures", f);
const EXPECTED = ["a.txt", "b.txt", "sub/c.txt"];
// The RAR fixtures come from the rarfile test-suite (their own content).
const EXPECTED_RAR = [
  "sub/dir1/file1.txt",
  "sub/dir2/file2.txt",
  "sub/with space/long fn.txt",
  "sub/üȵĩöḋè/file.txt",
];

function names(entries) {
  return entries.map((e) => e.name).sort();
}

for (const [label, file, expected] of [
  ["ZIP", "sample.zip", EXPECTED],
  ["7z", "sample.7z", EXPECTED],
  ["RAR v4", "sample-rar4.rar", EXPECTED_RAR],
  ["RAR v5", "sample-rar5.rar", EXPECTED_RAR],
  ["TAR.GZ", "sample.tar.gz", EXPECTED],
  ["TAR.ZST", "sample.tar.zst", EXPECTED],
]) {
  test(`lists ${label} entries with sizes`, async () => {
    const entries = await archives.listArchiveEntries(FIX(file));
    assert.deepStrictEqual(names(entries), [...expected].sort());
    const first = entries.find((e) => expected.includes(e.name));
    assert.ok(first.size > 0, "entries must carry a size");
  });
}

test("bare .zst lists as a single pseudo-entry", async () => {
  const entries = await archives.listArchiveEntries(FIX("hello.zst"));
  assert.strictEqual(entries.length, 1);
  // pseudo-entry keeps the archive name minus the .zst extension
  assert.strictEqual(entries[0].name, "hello");
  assert.ok(entries[0].size > 0);
});

test("unreadable/corrupt archives return []", async () => {
  assert.deepStrictEqual(await archives.listArchiveEntries(FIX("not-an-archive.zip")), []);
  const junk = path.join(os.tmpdir(), "fastlock-junk.zip");
  fs.writeFileSync(junk, Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]));
  assert.deepStrictEqual(await archives.listArchiveEntries(junk), []);
  fs.rmSync(junk, { force: true });
});

test("extracts a nested entry to a temp preview file", async () => {
  const dest = await archives.extractArchiveEntry(FIX("sample.zip"), "sub/c.txt");
  assert.ok(fs.existsSync(dest), "extracted file must exist");
  assert.strictEqual(fs.readFileSync(dest, "utf-8"), "nested content\n");
  fs.rmSync(dest, { force: true });
});

test("extracts from 7z and RAR too", async () => {
  const cases = [
    ["sample.7z", "a.txt", "hello world"],
    ["sample-rar5.rar", "sub/dir1/file1.txt", null],
  ];
  for (const [f, entry, needle] of cases) {
    const dest = await archives.extractArchiveEntry(FIX(f), entry);
    assert.ok(fs.existsSync(dest), `${f}: extracted file must exist`);
    assert.ok(fs.statSync(dest).size > 0, `${f}: extracted file must not be empty`);
    if (needle) assert.ok(fs.readFileSync(dest, "utf-8").includes(needle));
    fs.rmSync(dest, { force: true });
  }
});

test("extracts a single .zst payload", async () => {
  const dest = await archives.extractArchiveEntry(FIX("hello.zst"), "hello");
  assert.ok(fs.existsSync(dest));
  assert.ok(fs.readFileSync(dest, "utf-8").includes("hello world"));
  fs.rmSync(dest, { force: true });
});

test("extracting a missing entry rejects", async () => {
  await assert.rejects(() => archives.extractArchiveEntry(FIX("sample.zip"), "nope.txt"));
});

test("extracts several entries into a chosen directory", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fastlock-out-"));
  try {
    const r = await archives.extractArchiveEntries(FIX("sample.zip"), ["a.txt", "b.txt", "missing.txt"], dir);
    assert.strictEqual(r.done, 2);
    assert.deepStrictEqual(r.failed, ["missing.txt"]);
    assert.ok(fs.existsSync(path.join(dir, "a.txt")));
    assert.ok(fs.existsSync(path.join(dir, "b.txt")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("integrity check passes on a healthy archive", async () => {
  const r = await archives.checkArchiveIntegrity(FIX("sample.zip"));
  assert.strictEqual(r.failed.length, 0);
  assert.strictEqual(r.ok, r.total);
  assert.ok(r.total >= 3);
});

test("integrity check on bare .zst validates the frame", async () => {
  const r = await archives.checkArchiveIntegrity(FIX("hello.zst"));
  assert.strictEqual(r.ok, 1);
  assert.strictEqual(r.failed.length, 0);
});

test("readEntryBytes returns raw entry content", async () => {
  const buf = await archives.readEntryBytes(FIX("sample.tar.gz"), "b.txt");
  assert.ok(buf.toString("utf-8").includes("second file"));
});
