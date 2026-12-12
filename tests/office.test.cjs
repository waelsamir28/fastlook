"use strict";

// Tests for the Office preview parsers (electron/office.cjs):
// DOCX -> HTML, XLSX -> sheet rows, PPTX -> slide text; unsupported -> null.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const office = require("../electron/office.cjs");

const FIX = (f) => path.join(__dirname, "fixtures", f);

test("parses DOCX into HTML", async () => {
  const r = await office.parseOffice(FIX("sample.docx"));
  assert.ok(r, "result must not be null");
  assert.strictEqual(r.kind, "docx");
  assert.ok(r.html.includes("<p") || r.html.includes("<h1"), "must contain HTML blocks");
  assert.ok(r.html.includes("مرحبا"), "Arabic body text must survive");
  assert.ok(r.html.includes("12345"), "numbers must survive");
});

test("parses XLSX into sheet rows", async () => {
  const r = await office.parseOffice(FIX("sample.xlsx"));
  assert.ok(r);
  assert.strictEqual(r.kind, "xlsx");
  assert.strictEqual(r.sheets.length, 1);
  assert.strictEqual(r.sheets[0].name, "Data");
  const rows = r.sheets[0].rows;
  assert.deepStrictEqual(rows[0], ["Name", "Value"]);
  assert.strictEqual(rows[1][0], "أحمد");
  assert.strictEqual(rows[1][1], "42");
});

test("parses PPTX into slide texts", async () => {
  const r = await office.parseOffice(FIX("sample.pptx"));
  assert.ok(r);
  assert.strictEqual(r.kind, "pptx");
  assert.strictEqual(r.slides.length, 1);
  assert.ok(r.slides[0].text.includes("شريحة أولى"));
  assert.ok(r.slides[0].text.includes("محتوى تجريبي"));
});

test("unsupported formats return null (fallback viewer)", async () => {
  assert.strictEqual(await office.parseOffice(FIX("not-an-archive.zip")), null);
  assert.strictEqual(await office.parseOffice(FIX("sample.zip")), null);
});
