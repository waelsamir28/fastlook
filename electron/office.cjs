"use strict";

// Only document formatting and embedded raster images belong in the preview.
// In particular, keep the *text* of links, but never make them navigable.
function sanitizeDocument(html) {
  const sanitize = require("sanitize-html");
  return sanitize(html, {
    allowedTags: [
      "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code",
      "strong", "em", "b", "i", "u", "s", "del", "sub", "sup", "ul", "ol", "li", "img",
      "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    ],
    allowedAttributes: { img: ["src", "alt"], th: ["rowspan", "colspan"], td: ["rowspan", "colspan"] },
    allowedSchemes: ["data"],
    exclusiveFilter: ({ tag, attribs }) => tag === "img" && !/^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,/i.test(attribs.src),
  });
}

async function parseDocx(p) {
  const mammoth = require("mammoth");
  const { value } = await mammoth.convertToHtml({ path: p }, {
    includeEmbeddedStyleMap: false,
    externalFileAccess: false,
  });
  return { kind: "docx", html: sanitizeDocument(value) };
}

async function parseXlsx(p) {
  const readExcelFile = require("read-excel-file/node");
  const workbook = await readExcelFile(p, { trim: false });
  const MAX_ROWS = 5000;
  const MAX_COLS = 100;
  const sheets = workbook.slice(0, 30).map(({ sheet, data }) => {
    const rows = [];
    let truncated = false;
    for (const row of data) {
      if (!row?.some((cell) => cell != null && cell !== "")) continue;
      if (rows.length === MAX_ROWS) {
        truncated = true;
        break;
      }
      if (row.length > MAX_COLS) truncated = true;
      rows.push(row.slice(0, MAX_COLS).map((cell) => cell instanceof Date
        ? cell.toISOString().replace(/T00:00:00\.000Z$/, "")
        : String(cell ?? "")));
    }
    return { name: sheet, rows, truncated };
  });
  return { kind: "xlsx", sheets };
}

/** Extract the visible text of each slide (a:t runs), slide by slide. */
async function parsePptx(p) {
  const { withArchive } = require("./archives.cjs");
  return withArchive(p, async (entries, read) => {
    const slideNames = [...entries.keys()]
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    if (!slideNames.length) return null;
    const slides = [];
    for (const name of slideNames) {
      const xml = (await read(name)).toString("utf-8");
      const texts = [];
      for (const [, run] of xml.matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g)) {
        const t = run.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
        if (t.trim()) texts.push(t);
      }
      slides.push({ n: slides.length + 1, text: texts.join("  •  ") });
    }
    return { kind: "pptx", slides };
  });
}

/** Unsupported or unreadable files use the renderer's fallback viewer. */
async function parseOffice(p) {
  try {
    if (/\.docx$/i.test(p)) return await parseDocx(p);
    if (/\.xlsx$/i.test(p)) return await parseXlsx(p);
    if (/\.pptx$/i.test(p)) return await parsePptx(p);
  } catch {
    return null;
  }
  return null;
}

module.exports = { parseOffice, sanitizeDocument };
