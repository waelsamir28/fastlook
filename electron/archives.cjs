"use strict";

// ---------------------------------------------------------------------------
// Archive engine (no Electron imports — unit-testable with plain Node).
// ZIP / 7z / RAR v4+v5 / TAR / GZ / BZ2 / XZ / CAB / ISO via libarchive WASM,
// plus ZST / TAR.ZST via fzstd pre-decompression. Runs fully offline.
// ---------------------------------------------------------------------------
const fs = require("fs");
const path = require("path");
const os = require("os");

const MAX_ENTRY = 800 * 1024 * 1024; // 800 MB per-entry safety cap (in-memory)

let libPromise = null;
function getArchiveLib() {
  if (!libPromise) {
    libPromise = (async () => {
      const { pathToFileURL } = require("url");
      // Load the ESM entry from a REAL file: inside the packaged app the
      // package normally lives in app.asar, but worker_threads + WASM must
      // load from the unpacked area (electron-builder asarUnpack keeps it
      // there). In dev the app path is the plain project root.
      const appRoot = typeof process.env.FASTLOCK_APP_ROOT === "string" && process.env.FASTLOCK_APP_ROOT
        ? process.env.FASTLOCK_APP_ROOT
        : path.join(__dirname, "..");
      let entry = path.join(
        appRoot.replace(/app\.asar([\\/])/, "app.asar.unpacked$1"),
        "node_modules",
        "libarchive.js",
        "dist",
        "libarchive-node.mjs"
      );
      if (!fs.existsSync(entry)) entry = require.resolve("libarchive.js/dist/libarchive-node.mjs");
      const { Archive } = await import(pathToFileURL(entry).href);
      // The library's default worker path is built from URL.pathname, which
      // breaks on Windows drive letters ("/C:/...") and on paths containing
      // spaces (percent-encoded). Re-point it at a real absolute path while
      // reusing the library's own worker-thread client adapter.
      try {
        const { Worker } = require("worker_threads");
        const distDir = path.dirname(entry);
        const opts = Archive._options;
        if (opts && typeof opts.createClient === "function") {
          Archive.init({
            getWorker: () => new Worker(path.join(distDir, "worker-bundle-node.mjs")),
            createClient: opts.createClient,
          });
        }
      } catch {
        /* fall back to the library's default worker resolution */
      }
      return Archive;
    })();
  }
  return libPromise;
}

function extOf(p) {
  const m = /\.([^.\\/]+)$/.exec(p);
  return m ? m[1].toUpperCase() : "";
}

/** Reads the archive, transparently decompressing .zst (incl. .tar.zst). */
async function readSource(p) {
  const ext = extOf(p);
  if (ext === "ZST" || ext === "TZST") {
    const { decompress } = require("fzstd");
    const raw = fs.readFileSync(p);
    const out = decompress(raw);
    return { buf: Buffer.from(out), zstSingle: path.basename(p).replace(/\.zst$/i, "") };
  }
  return { buf: fs.readFileSync(p), zstSingle: null };
}

/**
 * Opens a file as an archive. Returns { archive, zstSingle } where zstSingle
 * is set when a bare .zst file turned out to be a compressed non-archive
 * (handled as a single pseudo-entry).
 */
async function openArchive(p) {
  const Archive = await getArchiveLib();
  const { buf, zstSingle } = await readSource(p);
  try {
    const archive = await Archive.open(new File([buf], path.basename(p)));
    // NOTE: libarchive resolves even for unrecognized data — callers must
    // treat "opened but zero entries + zstSingle" as a bare .zst payload.
    return { archive, zstSingle, size: buf.length };
  } catch (err) {
    if (zstSingle) return { archive: null, zstSingle, size: buf.length };
    throw err;
  }
}

/** List entries: [{ name, size }]. Returns [] when unreadable. */
async function listArchiveEntries(p) {
  try {
    const { archive, zstSingle, size } = await openArchive(p);
    if (!archive) return [{ name: zstSingle, size: size || 0 }];
    try {
      const entries = await archive.getFilesArray();
      if (entries.length === 0 && zstSingle) return [{ name: zstSingle, size: size || 0 }];
      return entries.map((e) => ({ name: e.path + e.file.name, size: e.file.size || 0 }));
    } finally {
      await archive.close();
    }
  } catch {
    return [];
  }
}

function safeBase(name) {
  const base = path.basename(name.replace(/\\/g, "/"));
  return base.replace(/[<>:"|?*\x00-\x1f]/g, "_") || "file";
}

/** Extracts ONE entry to a temp preview dir; returns the written path. */
async function extractArchiveEntry(p, entryName) {
  const { archive, zstSingle } = await openArchive(p);
  const writeZstSingle = async () => {
    const dest = path.join(os.tmpdir(), "fastlock-preview", safeBase(zstSingle));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, (await readSource(p)).buf);
    return dest;
  };
  if (!archive) {
    if (entryName === zstSingle) return writeZstSingle();
    throw new Error("العنصر غير موجود في الأرشيف");
  }
  try {
    const entries = await archive.getFilesArray();
    if (entries.length === 0 && zstSingle && entryName === zstSingle) return writeZstSingle();
    const target = entries.find((e) => e.path + e.file.name === entryName);
    if (!target) throw new Error("العنصر غير موجود في الأرشيف");
    const file = await target.file.extract();
    const bytes = Buffer.from(await file.arrayBuffer());
    const dest = path.join(os.tmpdir(), "fastlock-preview", safeBase(entryName));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes);
    return dest;
  } finally {
    await archive.close();
  }
}

/** Extracts several entries into destDir; returns { done, failed:[names] }. */
async function extractArchiveEntries(p, entryNames, destDir) {
  const { archive, zstSingle, size } = await openArchive(p);
  const failed = [];
  let done = 0;
  if (!archive) {
    for (const name of entryNames) {
      try {
        if (name !== zstSingle) throw new Error("missing");
        fs.writeFileSync(path.join(destDir, safeBase(name)), (await readSource(p)).buf);
        done++;
      } catch {
        failed.push(name);
      }
    }
    return { done, failed };
  }
  try {
    const entries = await archive.getFilesArray();
    const isZstSingle = entries.length === 0 && !!zstSingle;
    for (const name of entryNames) {
      try {
        if (isZstSingle) {
          if (name !== zstSingle) throw new Error("missing");
          fs.writeFileSync(path.join(destDir, safeBase(name)), (await readSource(p)).buf);
          done++;
          continue;
        }
        const target = entries.find((e) => e.path + e.file.name === name);
        if (!target) throw new Error("missing");
        const file = await target.file.extract();
        const bytes = Buffer.from(await file.arrayBuffer());
        fs.writeFileSync(path.join(destDir, safeBase(name)), bytes);
        done++;
      } catch {
        failed.push(name);
      }
    }
  } finally {
    await archive.close();
  }
  return { done, failed };
}

/**
 * Deep integrity check: extracts every entry (CRC is verified by libarchive).
 * Returns { total, ok, failed:[{name,error}], skipped }.
 */
async function checkArchiveIntegrity(p) {
  const { archive, zstSingle, size } = await openArchive(p);
  if (!archive) {
    // Bare .zst: decompression itself already validated the frame checksum.
    return { total: 1, ok: 1, failed: [], skipped: 0, single: true };
  }
  const result = { total: 0, ok: 0, failed: [], skipped: 0 };
  try {
    const entries = await archive.getFilesArray();
    if (entries.length === 0) {
      if (zstSingle) return { total: 1, ok: 1, failed: [], skipped: 0, single: true };
      // Opened but nothing readable inside -> treat as unreadable.
      return { total: 0, ok: 0, failed: [{ name: "-", error: "تعذّرت قراءة محتويات الأرشيف" }], skipped: 0 };
    }
    for (const e of entries) {
      const name = e.path + e.file.name;
      if (name.endsWith("/")) continue; // directories — nothing to verify
      result.total++;
      const sz = e.file.size || 0;
      if (sz > MAX_ENTRY) {
        result.skipped++;
        continue;
      }
      try {
        await e.file.extract(); // throws on CRC mismatch / encryption
        result.ok++;
      } catch (err) {
        result.failed.push({ name, error: String((err && err.message) || err).slice(0, 120) });
      }
    }
  } finally {
    await archive.close();
  }
  return result;
}

/** Reads one entry's raw bytes (used by the PPTX outline reader). */
async function readEntryBytes(p, entryName) {
  const { archive } = await openArchive(p);
  if (!archive) throw new Error("not an archive");
  try {
    const entries = await archive.getFilesArray();
    const target = entries.find((e) => e.path + e.file.name === entryName);
    if (!target) throw new Error("missing entry");
    const file = await target.file.extract();
    return Buffer.from(await file.arrayBuffer());
  } finally {
    await archive.close();
  }
}

module.exports = {
  listArchiveEntries,
  extractArchiveEntry,
  extractArchiveEntries,
  checkArchiveIntegrity,
  readEntryBytes,
};
