#!/usr/bin/env node
/**
 * Regenerates every branded asset from the source art in `assets/icon.png`:
 *
 *   build/icon.ico            multi-size exe / installer / uninstaller icon
 *   electron/icon.ico         tray + window + notification icon (same bytes)
 *   public/favicon.ico        browser/HTML favicon (small subset of sizes)
 *   public/logo.png           256px square logo used inside the UI
 *   build/installerHeader.bmp 150x57 NSIS page-header design
 *   build/installerSidebar.bmp 164x314 NSIS welcome/finish sidebar design
 *   build/uninstallerSidebar.bmp same design for the uninstaller
 *
 * Requires: npm i --no-save sharp  (run manually when the source art changes)
 * All NSIS outputs are classic 24-bit BMPs (MUI requirement); the ICO uses
 * BMP-encoded entries (NOT PNG-in-ICO) for maximum NSIS/Explorer compatibility.
 */
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "assets", "icon.png");

const ico = (buf) => sharp(buf);

/** Square 256x256 RGBA canvas with the logo centered and a small margin. */
async function squareCanvas(size = 256, margin = 0.07) {
  const inner = Math.round(size * (1 - margin * 2));
  const logo = await ico(readFileSync(SRC))
    .resize(inner, inner, { fit: "contain", kernel: "lanczos3" })
    .ensureAlpha()
    .png()
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: logo, gravity: "centre" }])
    .png()
    .toBuffer();
}

/** Pack RGBA buffers into a classic (BMP-encoded) multi-size .ico file. */
function buildIco(levels /* [{size, rgba}] */) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(levels.length, 4);

  const entries = [];
  const blobs = [];
  let offset = 6 + 16 * levels.length;

  for (const { size, rgba } of levels) {
    const andStride = Math.ceil(size / 8 / 4) * 4; // 1bpp rows padded to 4 bytes
    const xorSize = size * size * 4;
    const andSize = andStride * size;

    const info = Buffer.alloc(40);
    info.writeUInt32LE(40, 0);
    info.writeInt32LE(size, 4); // width
    info.writeInt32LE(size * 2, 8); // height (XOR + AND)
    info.writeUInt16LE(1, 12); // planes
    info.writeUInt16LE(32, 14); // bpp
    info.writeUInt32LE(0, 16); // BI_RGB
    info.writeUInt32LE(xorSize + andSize, 20);
    // rest (resolution/ppm/colors) stays zero

    // XOR bitmap: bottom-up BGRA
    const xor = Buffer.alloc(xorSize);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      for (let x = 0; x < size; x++) {
        const s = srcRow + x * 4;
        const d = dstRow + x * 4;
        xor[d] = rgba[s + 2]; // B
        xor[d + 1] = rgba[s + 1]; // G
        xor[d + 2] = rgba[s]; // R
        xor[d + 3] = rgba[s + 3]; // A
      }
    }

    // AND mask: bottom-up 1bpp, 1 = transparent (alpha < 128)
    const and = Buffer.alloc(andSize);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      for (let x = 0; x < size; x++) {
        if (rgba[srcRow + x * 4 + 3] < 128) {
          and[y * andStride + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // width (0 == 256)
    entry[1] = size >= 256 ? 0 : size; // height
    entry[2] = 0; // palette colors
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(info.length + xor.length + and.length, 8);
    entry.writeUInt32LE(offset, 12);

    entries.push(entry);
    blobs.push(info, xor, and);
    offset += entry.readUInt32LE(8);
  }

  return Buffer.concat([header, ...entries, ...blobs]);
}

/** Encode raw RGB (top-down) as a classic 24-bit BMP (bottom-up, row-padded). */
function bmp24(width, height, rgb) {
  const stride = Math.ceil((width * 3) / 4) * 4;
  const pixelsSize = stride * height;
  const buf = Buffer.alloc(54 + pixelsSize);
  buf.write("BM", 0);
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10); // pixel data offset
  buf.writeUInt32LE(40, 14); // DIB header size
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22); // positive => bottom-up
  buf.writeUInt16LE(1, 26); // planes
  buf.writeUInt16LE(24, 28); // bpp
  buf.writeUInt32LE(pixelsSize, 34);
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 3;
    const dstRow = 54 + y * stride;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * 3;
      const d = dstRow + x * 3;
      buf[d] = rgb[s + 2]; // B
      buf[d + 1] = rgb[s + 1]; // G
      buf[d + 2] = rgb[s]; // R
    }
  }
  return buf;
}

const logoDataUrl = async () =>
  "data:image/png;base64," + (await squareCanvas(256)).toString("base64");

/** 150x57 NSIS page header: violet gradient, logo + product name. */
async function headerBmp() {
  const W = 150, H = 57, SS = 2; // supersample for clean edges
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SS}" height="${H * SS}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4c1d95"/><stop offset=".55" stop-color="#6d28d9"/><stop offset="1" stop-color="#2563eb"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <rect width="${W}" height="${H}" fill="url(#shine)"/>
  <circle cx="132" cy="10" r="26" fill="#a78bfa" opacity=".25"/>
  <circle cx="140" cy="52" r="18" fill="#60a5fa" opacity=".22"/>
  <image href="${await logoDataUrl()}" x="6" y="6.5" width="44" height="44" preserveAspectRatio="xMidYMid meet"/>
  <text x="56" y="27" font-family="DejaVu Sans" font-size="11.5" font-weight="bold" fill="#ffffff">ALG-FASTLOCK</text>
  <rect x="56" y="33" width="52" height="2.5" rx="1.25" fill="#c4b5fd"/>
  <text x="56" y="46" font-family="DejaVu Sans" font-size="7.5" fill="#ddd6fe">instant file preview</text>
</svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .resize(W, H, { kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H || info.channels !== 3) throw new Error("header render mismatch");
  return bmp24(W, H, data);
}

/** 164x314 NSIS welcome/finish sidebar: deep gradient, glow, logo, name. */
async function sidebarBmp() {
  const W = 164, H = 314, SS = 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SS}" height="${H * SS}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b1220"/><stop offset=".55" stop-color="#1e1b4b"/><stop offset="1" stop-color="#312e81"/>
    </linearGradient>
    <radialGradient id="glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#8b5cf6" stop-opacity=".65"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#3b82f6" stop-opacity=".4"/><stop offset="1" stop-color="#3b82f6" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.1" fill="#a78bfa" opacity=".28"/>
    </pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <ellipse cx="82" cy="118" rx="96" ry="96" fill="url(#glow)"/>
  <ellipse cx="140" cy="250" rx="80" ry="80" fill="url(#glow2)"/>
  <rect y="220" width="${W}" height="94" fill="url(#dots)"/>
  <circle cx="82" cy="118" r="74" fill="none" stroke="#a78bfa" stroke-opacity=".35" stroke-width="1.2"/>
  <circle cx="82" cy="118" r="88" fill="none" stroke="#60a5fa" stroke-opacity=".18" stroke-width="1"/>
  <image href="${await logoDataUrl()}" x="24" y="72" width="116" height="116" preserveAspectRatio="xMidYMid meet"/>
  <text x="82" y="226" text-anchor="middle" font-family="DejaVu Sans" font-size="14" font-weight="bold" fill="#ffffff">ALG-FASTLOCK</text>
  <rect x="52" y="236" width="60" height="3" rx="1.5" fill="#8b5cf6"/>
  <text x="82" y="256" text-anchor="middle" font-family="DejaVu Sans" font-size="8.5" fill="#c4b5fd">instant file preview</text>
  <text x="82" y="272" text-anchor="middle" font-family="DejaVu Sans" font-size="7.5" fill="#94a3b8">PDF · JPG · PNG · DOCX · XLSX</text>
  <rect x="0" y="${H - 4}" width="${W}" height="4" fill="#7c3aed"/>
</svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .resize(W, H, { kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H || info.channels !== 3) throw new Error("sidebar render mismatch");
  return bmp24(W, H, data);
}

async function levelsFor(canvasPng, sizes) {
  const out = [];
  for (const size of sizes) {
    const { data } = await sharp(canvasPng)
      .resize(size, size, { kernel: "lanczos3" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    out.push({ size, rgba: data });
  }
  return out;
}

async function main() {
  mkdirSync(join(ROOT, "public"), { recursive: true });

  const canvas = await squareCanvas(256);
  writeFileSync(join(ROOT, "public", "logo.png"), canvas);

  const full = await levelsFor(canvas, [16, 24, 32, 48, 64, 128, 256]);
  const icoBuf = buildIco(full);
  writeFileSync(join(ROOT, "build", "icon.ico"), icoBuf);
  writeFileSync(join(ROOT, "electron", "icon.ico"), icoBuf);

  const fav = await levelsFor(canvas, [16, 32, 48]);
  writeFileSync(join(ROOT, "public", "favicon.ico"), buildIco(fav));

  writeFileSync(join(ROOT, "build", "installerHeader.bmp"), await headerBmp());
  const sidebar = await sidebarBmp();
  writeFileSync(join(ROOT, "build", "installerSidebar.bmp"), sidebar);
  copyFileSync(join(ROOT, "build", "installerSidebar.bmp"), join(ROOT, "build", "uninstallerSidebar.bmp"));

  // keep the conventional electron-builder source-art file in sync
  copyFileSync(SRC, join(ROOT, "build", "icon.png"));

  console.log("brand assets written:",
    ["build/icon.ico", "electron/icon.ico", "public/favicon.ico", "public/logo.png",
     "build/installerHeader.bmp", "build/installerSidebar.bmp", "build/uninstallerSidebar.bmp",
     "build/icon.png"].join(", "));
}

main().catch((e) => { console.error(e); process.exit(1); });
