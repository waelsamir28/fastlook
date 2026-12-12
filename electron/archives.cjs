"use strict";

// Archive operations are shared by the Electron app, the Office parser and node:test.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { promisify } = require("node:util");
const zlib = require("node:zlib");
const { Worker } = require("node:worker_threads");
const Comlink = require("comlink");
const nodeEndpoint = require("comlink/dist/umd/node-adapter.js");

// The WASM reader holds a copy of the input and extracts a whole entry in memory.
const MAX_BYTES = 800 * 1024 * 1024;
const previewFiles = new Set();

async function withReader(bytes, use) {
  // Resolve the *complete* path before replacing app.asar: the app root itself
  // ends in app.asar. Worker threads and WASM need a physical, unescaped path.
  const script = require.resolve("libarchive.js/dist/worker-bundle-node.mjs")
    .replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
  const worker = new Worker(script);
  const failure = new Promise((_, reject) => {
    worker.once("error", reject);
    worker.once("exit", () => reject(new Error("توقف محرك الأرشيف")));
  });
  async function run() {
    // Use libarchive.js's flat worker interface. getFilesArray() builds a
    // JS object tree keyed by untrusted filenames and loses some paths.
    const Client = Comlink.wrap(nodeEndpoint(worker));
    const ready = Promise.withResolvers();
    const client = await new Client(Comlink.proxy(ready.resolve));
    await ready.promise;
    const opened = Promise.withResolvers();
    await client.open(new Blob([bytes]), Comlink.proxy(opened.resolve));
    await opened.promise;
    const entries = new Map();
    for (const entry of await client.listFiles()) {
      if (entry.type === "FILE" && !entries.has(entry.path)) entries.set(entry.path, entry.size);
    }
    const read = async (name) => {
      const size = entries.get(name);
      if (size === undefined) throw new Error("العنصر غير موجود في الأرشيف");
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_BYTES) throw new Error("حجم العنصر غير مدعوم");
      const entry = await client.extractSingleFile(name);
      if (!entry?.fileData || entry.fileData.length !== size) throw new Error("تعذّر قراءة العنصر كاملاً");
      return Buffer.from(entry.fileData.buffer, entry.fileData.byteOffset, entry.fileData.byteLength);
    };
    return use(entries, read);
  }
  try {
    return await Promise.race([run(), failure]);
  } finally {
    await worker.terminate();
  }
}

/** Open once per operation; this also avoids reloading a PPTX for every slide. */
async function withArchive(p, use) {
  const info = await fs.promises.stat(p);
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error("حجم الأرشيف غير مدعوم");
  let bytes = await fs.promises.readFile(p);
  if (/\.(?:zst|tzst|gz)$/i.test(p)) {
    const decompress = /\.gz$/i.test(p) ? zlib.gunzip : zlib.zstdDecompress;
    bytes = await promisify(decompress)(bytes, { maxOutputLength: MAX_BYTES });
    const tar = /\.(?:tar\.(?:zst|gz)|tzst)$/i.test(p) || bytes.toString("ascii", 257, 262) === "ustar";
    if (!tar) {
      const name = path.basename(p).replace(/\.(?:zst|gz)$/i, "") || "file";
      return use(new Map([[name, bytes.length]]), async (key) => {
        if (key !== name) throw new Error("العنصر غير موجود في الأرشيف");
        return bytes;
      }, true);
    }
  }
  return withReader(bytes, use);
}

async function listArchiveEntries(p) {
  try {
    return await withArchive(p, (entries) => Array.from(entries, ([name, size]) => ({ name, size })));
  } catch {
    return [];
  }
}

function readEntryBytes(p, entryName) {
  return withArchive(p, (_, read) => read(entryName));
}

function safeParts(name) {
  // Reject absolute paths, parent references, Windows devices, ADS and names
  // Windows silently normalizes. Never reinterpret a bad path as another file.
  const parts = name.split(/[\\/]/).filter((part) => part !== ".");
  if (!parts.length || parts.some((part) => !part || /[<>:"|?*\x00-\x1f]|[. ]$/.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error("مسار غير صالح داخل الأرشيف");
  }
  return parts;
}

/** Never share a preview path between different archives, even for identical names. */
async function extractArchiveEntry(p, entryName) {
  const base = safeParts(entryName).at(-1);
  const bytes = await readEntryBytes(p, entryName);
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "fastlock-preview-"));
  const dest = path.join(dir, base);
  previewFiles.add(dest);
  await fs.promises.writeFile(dest, bytes, { flag: "wx" });
  return dest;
}

function clearPreviews() {
  for (const dest of previewFiles) {
    try {
      fs.rmSync(dest, { force: true });
      // Do not recursively remove other files the user may have saved here.
      fs.rmdirSync(path.dirname(dest));
    } catch { /* The file may still be in use by another app. */ }
  }
  previewFiles.clear();
}

async function extractArchiveEntries(p, entryNames, destDir) {
  return withArchive(p, async (_, read) => {
    const failed = [];
    let done = 0;
    for (const name of entryNames) {
      try {
        const parts = safeParts(name);
        const base = parts.pop();
        const bytes = await read(name);
        let dir = destDir;
        for (const part of parts) {
          dir = path.join(dir, part);
          try {
            await fs.promises.mkdir(dir);
          } catch (e) {
            // lstat rejects existing symlinks and Windows junctions.
            if (e.code !== "EEXIST" || !(await fs.promises.lstat(dir)).isDirectory()) throw e;
          }
        }
        await fs.promises.writeFile(path.join(dir, base), bytes, { flag: "wx" });
        done++;
      } catch {
        failed.push(name);
      }
    }
    return { done, failed };
  });
}

async function checkArchiveIntegrity(p) {
  return withArchive(p, async (entries, read, single) => {
    const result = { total: entries.size, ok: 0, failed: [], skipped: 0 };
    if (single) result.single = true;
    if (!entries.size) result.failed.push({ name: "-", error: "تعذّرت قراءة محتويات الأرشيف" });
    for (const [name, size] of entries) {
      if (size > MAX_BYTES) {
        result.skipped++;
        continue;
      }
      try {
        await read(name);
        result.ok++;
      } catch (err) {
        result.failed.push({ name, error: String(err.message || err).slice(0, 120) });
      }
    }
    return result;
  });
}

module.exports = {
  withArchive,
  listArchiveEntries,
  extractArchiveEntry,
  extractArchiveEntries,
  checkArchiveIntegrity,
  readEntryBytes,
  clearPreviews,
};
