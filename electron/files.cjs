"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Readable } = require("node:stream");

const TEXT_LIMIT = 5 * 1024 * 1024;

/** Where generated thumbnails live; main points this at userData/thumbs. */
let thumbDir = null;
function setThumbDir(dir) {
  thumbDir = dir;
}
function clearThumbDir() {
  if (!thumbDir) return;
  try { fs.rmSync(thumbDir, { recursive: true, force: true }); } catch { /* ignore */ }
}

/** Downscale via Electron's nativeImage when available (main process only).
 *  Returns null in plain Node or for images already small enough, in which
 *  case the caller serves the original bytes instead. */
async function getThumb(p, info) {
  if (!thumbDir) return null;
  let nativeImage;
  try {
    nativeImage = require("electron").nativeImage;
  } catch {
    return null;
  }
  if (!nativeImage || typeof nativeImage.createFromPath !== "function") return null; // plain Node test env
  const key = crypto.createHash("sha1").update(`${p}|${info.mtimeMs}|${info.size}`).digest("hex") + ".jpg";
  const dest = path.join(thumbDir, key);
  try {
    return await fs.promises.readFile(dest);
  } catch { /* miss — generate below */ }
  try {
    const img = nativeImage.createFromPath(p);
    if (!img || img.isEmpty()) return null;
    const { width } = img.getSize();
    if (width <= 256) return null; // already small — serve the original
    const jpeg = img.resize({ width: 256 }).toJPEG(72);
    if (!jpeg || !jpeg.length) return null;
    await fs.promises.mkdir(thumbDir, { recursive: true });
    await fs.promises.writeFile(dest, jpeg);
    return jpeg;
  } catch {
    return null;
  }
}

function extOf(name) {
  const m = /\.([^.\\/]+)$/.exec(name);
  return m ? m[1].toUpperCase() : "";
}

function fileInfo(p, st) {
  return {
    path: p,
    name: path.basename(p) || p,
    ext: extOf(p),
    isDir: st.isDirectory(),
    sizeBytes: st.size,
    modified: st.mtime.toISOString(),
  };
}

async function stat(p) {
  return fileInfo(p, await fs.promises.stat(p));
}

async function readDir(p) {
  const entries = await fs.promises.readdir(p, { withFileTypes: true });
  const out = [];
  // Bound the number of outstanding stat calls, especially on network drives.
  for (let i = 0; i < entries.length; i += 64) {
    const batch = await Promise.all(entries.slice(i, i + 64).map(async (entry) => {
      const child = path.join(p, entry.name);
      try {
        return await stat(child);
      } catch {
        return fileInfo(child, { isDirectory: () => entry.isDirectory(), size: 0, mtime: new Date(0) });
      }
    }));
    out.push(...batch);
  }
  return out.sort((a, b) => a.isDir === b.isDir ? a.name.localeCompare(b.name, "ar") : a.isDir ? -1 : 1);
}

async function readText(p) {
  const file = await fs.promises.open(p, "r");
  try {
    const { size } = await file.stat();
    // Limit the read itself, not just the string returned to the renderer.
    const buffer = Buffer.alloc(Math.min(size, TEXT_LIMIT));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const encoding = buffer[0] === 0xff && buffer[1] === 0xfe ? "utf-16le"
      : buffer[0] === 0xfe && buffer[1] === 0xff ? "utf-16be" : "utf-8";
    let text = new TextDecoder(encoding).decode(buffer.subarray(0, bytesRead), { stream: size > bytesRead });
    if (size > bytesRead) text += `\n\n… (تم اقتطاع الملف — الحجم الكلي ${(size / 1024 / 1024).toFixed(1)} MB)`;
    return text;
  } finally {
    await file.close();
  }
}

// Only passive preview types belong on this protocol. Text and HTML are
// displayed as text via IPC, never as navigable documents.
const MIME = {
  PNG: "image/png", JPG: "image/jpeg", JPEG: "image/jpeg", WEBP: "image/webp",
  GIF: "image/gif", BMP: "image/bmp", ICO: "image/x-icon", SVG: "image/svg+xml",
  AVIF: "image/avif", TIF: "image/tiff", TIFF: "image/tiff",
  PDF: "application/pdf",
  MP4: "video/mp4", WEBM: "video/webm", MKV: "video/x-matroska", AVI: "video/x-msvideo",
  MOV: "video/quicktime", WMV: "video/x-ms-wmv", M4V: "video/mp4", FLV: "video/x-flv",
  MP3: "audio/mpeg", WAV: "audio/wav", OGG: "audio/ogg", FLAC: "audio/flac",
  M4A: "audio/mp4", AAC: "audio/aac", WMA: "audio/x-ms-wma", OPUS: "audio/ogg",
};

// Chromium uses single byte ranges for seeking in media and large PDFs.
function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2]) || !size) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? { start, end } : null;
}

async function handleFastlock(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
  const url = new URL(request.url);
  // URLSearchParams already decodes the query. Decoding twice breaks literal
  // '%' and can silently select a different file for names like 'a%20b.jpg'.
  const p = url.searchParams.get("path");
  if (url.protocol !== "fastlock:" || url.host !== "open" || !p || !path.isAbsolute(p)) {
    return new Response(null, { status: 404 });
  }
  const type = MIME[extOf(p)];
  if (!type) return new Response(null, { status: 415 });
  const info = await fs.promises.stat(p).catch(() => null);
  if (!info?.isFile()) return new Response(null, { status: 404 });

  const size = info.size;
  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  if (type === "image/svg+xml") headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";

  // Grid thumbnails: fastlock://open?path=…&thumb=1 → cached 256px JPEG.
  if (url.searchParams.get("thumb") === "1" && type.startsWith("image/") && type !== "image/svg+xml") {
    const thumb = await getThumb(p, info);
    if (thumb) {
      return new Response(thumb, {
        headers: { ...headers, "Content-Type": "image/jpeg", "Content-Length": String(thumb.length), "Cache-Control": "private, max-age=86400" },
        status: 200,
      });
    }
    // no nativeImage (plain Node) or small image → fall through to the original
  }

  const range = request.headers.get("range");
  const bounds = range ? byteRange(range, size) : { start: 0, end: size - 1 };
  if (!bounds) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const { start, end } = bounds;
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  headers["Content-Length"] = String(end - start + 1);
  const body = request.method === "HEAD" || size === 0 ? null : Readable.toWeb(
    fs.createReadStream(p, { start, end, signal: request.signal }),
    { strategy: { highWaterMark: 2 } }
  );
  return new Response(body, { headers, status: range ? 206 : 200 });
}

module.exports = { stat, readDir, readText, handleFastlock, setThumbDir, clearThumbDir, getThumb };
