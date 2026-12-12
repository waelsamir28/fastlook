"use strict";

// ---------------------------------------------------------------------------
// Office preview parsers (no Electron imports — unit-testable with Node).
//   DOCX  -> HTML via mammoth
//   XLSX  -> sheet rows via SheetJS
//   PPTX  -> per-slide text extracted from the OOXML (via the archive engine)
// Legacy .doc/.ppt/.od* are not parsed -> renderer falls back to
// "open with the default program".
// ---------------------------------------------------------------------------
const path = require("path");

function extOf(p) {
  const m = /\.([^.\\/]+)$/.exec(p);
  return m ? m[1].toUpperCase() : "";
}

async function parseDocx(p) {
  const mammoth = require("mammoth");
  const { value } = await mammoth.convertToHtml({ path: p });
  return { kind: "docx", html: value };
}

async function parseXlsx(p) {
  const XLSX = require("xlsx");
  const wb = XLSX.readFile(p, { cellDates: true, dense: false });
  const MAX_ROWS = 5000;
  const MAX_COLS = 100;
  const sheets = wb.SheetNames.slice(0, 30).map((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false, blankrows: false });
    const capped = rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS).map((c) => String(c ?? "")));
    return { name, rows: capped, truncated: rows.length > MAX_ROWS };
  });
  return { kind: "xlsx", sheets };
}

/** Extracts the visible text of each slide (a:t runs), slide by slide. */
async function parsePptx(p) {
  const archives = require("./archives.cjs");
  const listed = await archives.listArchiveEntries(p);
  const slideNames = listed
    .map((e) => e.name)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => {
      const na = parseInt(/slide(\d+)/.exec(a)[1], 10);
      const nb = parseInt(/slide(\d+)/.exec(b)[1], 10);
      return na - nb;
    });
  const slides = [];
  for (let i = 0; i < slideNames.length; i++) {
    try {
      const buf = await archives.readEntryBytes(p, slideNames[i]);
      const xml = buf.toString("utf-8");
      const texts = [];
      const re = /<a:t>([^<]*)<\/a:t>/g;
      let m;
      while ((m = re.exec(xml)) !== null) {
        const t = m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
        if (t.trim()) texts.push(t);
      }
      slides.push({ n: i + 1, text: texts.join("  •  ") });
    } catch {
      slides.push({ n: i + 1, text: "" });
    }
  }
  return { kind: "pptx", slides };
}

/** Returns a preview object, or null when this format isn't supported. */
async function parseOffice(p) {
  const ext = extOf(p);
  try {
    if (ext === "DOCX") return await parseDocx(p);
    if (ext === "XLSX") return await parseXlsx(p);
    if (ext === "PPTX") return await parsePptx(p);
  } catch {
    return null;
  }
  return null;
}

module.exports = { parseOffice };
