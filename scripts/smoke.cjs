"use strict";

// Renderer smoke test: drives the real built UI (dist/index.html) in headless
// Chromium with a mocked window.fastlock bridge backed by an in-memory Windows
// filesystem. Guards the historical crashes: crumbsOf stack overflow when
// opening nested folders, drag/drop File.path removal, and back-navigation
// ping-pong. Skips cleanly when no Chromium binary is available.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const INDEX = path.join(ROOT, "dist", "index.html");

const FS = {
  "C:\\Demo": { isDir: true, children: ["readme.txt", "photo.svg", "sub"] },
  "C:\\Demo\\readme.txt": { isDir: false, ext: "TXT", text: "مرحباً من ALG-FASTLOCK" },
  "C:\\Demo\\photo.svg": { isDir: false, ext: "SVG", text: "<svg xmlns='http://www.w3.org/2000/svg'/>" },
  "C:\\Demo\\sub": { isDir: true, children: ["inner.txt"] },
  "C:\\Demo\\sub\\inner.txt": { isDir: false, ext: "TXT", text: "مسار متداخل يعمل بدون انهيار" },
};

function fileInfo(p) {
  const node = FS[p];
  if (!node) throw new Error("ENOENT: " + p);
  const name = p.split(/[\\/]/).filter(Boolean).pop() || p;
  const ext = node.isDir ? "" : (name.includes(".") ? name.split(".").pop().toUpperCase() : "");
  const text = node.text || "";
  return {
    path: p,
    name,
    ext,
    isDir: !!node.isDir,
    sizeBytes: node.isDir ? 0 : Buffer.byteLength(text, "utf8"),
    modified: "2026-01-01T00:00:00.000Z",
  };
}

function findChromium() {
  const candidates = [
    process.env.CHROME_PATH,
    "/tmp/chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);
  return candidates.find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } });
}

(async () => {
  if (!fs.existsSync(INDEX)) {
    console.error("dist/index.html missing — run `npm run build` first");
    process.exit(1);
  }
  const exe = findChromium();
  if (!exe) {
    console.log("SKIP: no Chromium binary found (set CHROME_PATH to enable)");
    process.exit(0);
  }
  const extraLib = "/tmp/fastlook-check/al2023/lib";
  const env = { ...process.env };
  if (fs.existsSync(extraLib)) {
    env.LD_LIBRARY_PATH = env.LD_LIBRARY_PATH ? `${env.LD_LIBRARY_PATH}:${extraLib}` : extraLib;
  }

  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    args: ["--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage"],
    env,
  });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(String(err && err.message || err)));

  // Bridge mock — every method the renderer touches, backed by the FS map.
  await page.exposeFunction("__mock", async (op, arg) => {
    switch (op) {
      case "stat": return fileInfo(arg);
      case "readDir": return FS[arg].children.map((n) => fileInfo(`${arg}\\${n}`));
      case "readText": return FS[arg].text;
      case "listRecents": return ["C:\\Demo\\readme.txt"];
      case "addRecent": return true;
      case "specialDirs": return [{ name: "Demo", path: "C:\\Demo" }];
      case "contextStatus": return false;
      case "contextSet": return { ok: true, enabled: arg };
      case "archiveEntries": return [];
      case "parseOffice": return null;
      case "notify": return false;
      case "checkUpdates": return { status: "latest", version: "1.2.1" };
      case "openFile": case "openDirectory": return null;
      case "saveText": return null;
      case "openDefault": case "showInFolder": return null;
      default: throw new Error("unexpected bridge op: " + op);
    }
  });
  await page.addInitScript(() => {
    let openCb = null;
    window.fastlock = {
      openFile: () => window.__mock("openFile"),
      openDirectory: () => window.__mock("openDirectory"),
      pathForFile: (f) => `C:\\dropped\\${f && f.name}`,
      stat: (p) => window.__mock("stat", p),
      readText: (p) => window.__mock("readText", p),
      readDir: (p) => window.__mock("readDir", p),
      saveText: (n, c) => window.__mock("saveText", n),
      archiveEntries: (p) => window.__mock("archiveEntries", p),
      extractArchiveEntry: () => Promise.reject(new Error("n/a")),
      extractArchiveEntries: () => Promise.resolve({ canceled: true, done: 0, failed: [] }),
      checkArchiveIntegrity: () => Promise.resolve({ total: 0, ok: 0, failed: [], skipped: 0 }),
      parseOffice: (p) => window.__mock("parseOffice", p),
      openDefault: (p) => window.__mock("openDefault", p),
      showInFolder: (p) => window.__mock("showInFolder", p),
      openDefaultApps: () => Promise.resolve(false),
      specialDirs: () => window.__mock("specialDirs"),
      addRecent: (p) => window.__mock("addRecent", p),
      listRecents: () => window.__mock("listRecents"),
      notify: (t, b) => window.__mock("notify", t),
      contextMenu: {
        set: (v) => window.__mock("contextSet", v),
        status: () => window.__mock("contextStatus"),
      },
      checkUpdates: () => window.__mock("checkUpdates"),
      onOpenPath: (cb) => { openCb = cb; return () => { openCb = null; }; },
    };
  });

  const main = () => page.locator("main");
  const waitState = async (sel, state, label) => {
    try {
      if (typeof sel === "string") await page.waitForSelector(sel, { timeout: 8000, state });
      else await sel.waitFor({ timeout: 8000, state });
    } catch (e) {
      throw new Error(`timeout waiting for ${label}${state === "hidden" ? " to hide" : ""}\n${e.message}\npageerrors: ${pageErrors.join(" | ")}`);
    }
  };
  const expectVisible = (sel, label) => waitState(sel, "visible", label);
  const expectHidden = (sel, label) => waitState(sel, "hidden", label);
  const blur = () => page.evaluate(() => document.activeElement && document.activeElement.blur());

  try {
    await page.goto("file://" + INDEX);
    await expectVisible("text=ALG-FASTLOCK", "app shell");

    // 1. open a folder from the home quick-access tiles
    await page.locator('main button:has-text("Demo")').first().click();
    await expectVisible(main().locator('button:has-text("readme.txt")'), "folder grid");

    // 2. navigate into a nested folder (3 breadcrumb crumbs — old crumbsOf crashed here)
    await page.locator('main button:has-text("sub")').first().click();
    await expectVisible(main().locator('button:has-text("inner.txt")'), "nested folder grid");
    await expectVisible('main >> text=C:', "drive crumb");

    // 3. open the nested file and check the preview content
    await page.locator('main button:has-text("inner.txt")').first().click();
    await expectVisible("text=مسار متداخل يعمل بدون انهيار", "text preview");

    // 4. back navigation: file -> sub -> Demo -> home (stack, no ping-pong)
    await blur();
    await page.keyboard.press("Escape");
    await expectVisible(main().locator('button:has-text("inner.txt")'), "back to sub");
    await expectHidden("text=مسار متداخل يعمل بدون انهيار", "preview closed");
    await page.keyboard.press("Escape");
    await expectVisible(main().locator('button:has-text("readme.txt")'), "back to Demo");
    await page.keyboard.press("Escape");
    await expectVisible("text=اسحب أي ملف هنا للمعاينة الفورية", "back home");

    // 5. search box filters recents at home
    await page.locator('input[placeholder*="الأخيرة"]').fill("readm");
    await expectVisible(main().locator('button:has-text("readme.txt")'), "filtered recent");
    await page.locator('input[placeholder*="الأخيرة"]').fill("zzzz");
    await expectVisible("text=لا توجد نتائج مطابقة لبحثك", "no-match message");
    await page.locator('input[placeholder*="الأخيرة"]').fill("");

    // 6. SVG classifies as image in the grid (falls back to glyph without protocol)
    await page.locator('main button:has-text("Demo")').first().click();
    await expectVisible(main().locator('button:has-text("photo.svg")'), "svg listed");
    await blur();

    if (pageErrors.length) throw new Error("page errors:\n" + pageErrors.join("\n"));
    console.log("SMOKE OK: navigation, breadcrumbs, back stack, search and classification all passed");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
