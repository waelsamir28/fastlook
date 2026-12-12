"use strict";

// Renderer smoke test: drives the real built UI (dist/index.html) in headless
// Chromium with a mocked window.fastlock bridge backed by an in-memory Windows
// filesystem. Guards the historical crashes (crumbsOf stack overflow, drag/drop
// File.path removal, back ping-pong) plus the v1.3.0 features: settings page,
// theme/accent/language switching and the floating #preview window.
// Skips cleanly when no Chromium binary is available.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const INDEX = path.join(ROOT, "dist", "index.html");

const FS = {
  "C:\\Demo": { isDir: true, children: ["readme.txt", "photo.svg", "pic2.png", "sub"] },
  "C:\\Demo\\readme.txt": { isDir: false, ext: "TXT", text: "مرحباً من ALG-FASTLOCK" },
  "C:\\Demo\\photo.svg": { isDir: false, ext: "SVG", text: "<svg xmlns='http://www.w3.org/2000/svg'/>" },
  "C:\\Demo\\pic2.png": { isDir: false, ext: "PNG", text: "PNGDATA-TWO" },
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
      case "checkUpdates": return { status: "latest", version: "1.3.0" };
      case "openFile": case "openDirectory": return null;
      case "saveText": return null;
      case "openDefault": case "showInFolder": return null;
      case "copyPng": case "copyText": return true;
      case "openExternal": return false;
      case "privacyClear": return [];
      case "logAdd": return true;
      case "logGet": return { version: "1.3.0", platform: "win32", arch: "x64", entries: [] };
      case "hotkeyStatus": return { registered: "Ctrl+Alt+Space", requested: "Ctrl+Alt+Space" };
      case "settingsExport": return "C:\\Users\\USER\\fastlock-settings.json";
      case "settingsImport": return { canceled: true };
      case "previewOpen": case "previewHide": case "previewOpenMain": return true;
      case "previewShown": case "previewReady": return null;
      case "previewPin": return arg;
      case "previewOpacity": return arg;
      default: throw new Error("unexpected bridge op: " + op);
    }
  });
  await page.addInitScript(() => {
    let openCb = null;
    let previewCb = null;
    let settingsCb = null;
    const DEFAULTS = {
      theme: "dark", accent: "violet", lang: "ar", closeBehavior: "tray",
      startAtLogin: false, globalHotkey: "Ctrl+Alt+Space", thumbCache: true,
      floating: { theme: "glass", opacity: 1, pin: true, bounds: null, sizes: {} },
    };
    let mockSettings = JSON.parse(JSON.stringify(DEFAULTS));
    window.__firePreview = (p) => { if (previewCb) previewCb(p); };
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
      settingsGet: () => Promise.resolve({
        settings: JSON.parse(JSON.stringify(mockSettings)),
        hotkey: mockSettings.globalHotkey, version: "1.3.0", startAtLoginActual: false,
      }),
      settingsSet: (patch) => {
        mockSettings = { ...mockSettings, ...patch,
          floating: { ...mockSettings.floating, ...(patch && patch.floating) } };
        if (settingsCb) settingsCb(mockSettings);
        return Promise.resolve({ settings: JSON.parse(JSON.stringify(mockSettings)), hotkey: mockSettings.globalHotkey });
      },
      settingsReset: () => {
        mockSettings = JSON.parse(JSON.stringify(DEFAULTS));
        if (settingsCb) settingsCb(mockSettings);
        return Promise.resolve(JSON.parse(JSON.stringify(mockSettings)));
      },
      settingsExport: () => window.__mock("settingsExport"),
      settingsImport: () => window.__mock("settingsImport"),
      onSettings: (cb) => { settingsCb = cb; return () => { settingsCb = null; }; },
      privacyClear: (k) => window.__mock("privacyClear", k),
      logAdd: (e) => window.__mock("logAdd", e),
      logGet: () => window.__mock("logGet"),
      hotkeyStatus: () => window.__mock("hotkeyStatus"),
      copyPng: (d) => window.__mock("copyPng", d),
      copyText: (t) => window.__mock("copyText", t),
      openExternal: (u) => window.__mock("openExternal", u),
      previewOpen: (p) => window.__mock("previewOpen", p),
      previewReady: () => { void window.__mock("previewReady"); },
      previewShown: (i) => window.__mock("previewShown", i),
      previewPin: (on) => window.__mock("previewPin", on),
      previewOpacity: (v) => window.__mock("previewOpacity", v),
      previewHide: () => window.__mock("previewHide"),
      previewOpenMain: (p) => window.__mock("previewOpenMain", p),
      onPreviewShow: (cb) => { previewCb = cb; return () => { previewCb = null; }; },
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
    // the brand logo (public/logo.png) renders in the top bar
    await expectVisible('img[src="logo.png"]', "brand logo");

    // 1. open a folder from the home quick-access tiles
    await page.locator('main button:has-text("Demo")').first().click();
    await expectVisible(main().locator('button:has-text("readme.txt")'), "folder grid");

    // 2. grid images use cached thumbnails when the cache is enabled
    await expectVisible('main img[src*="thumb=1"]', "thumbnail url");

    // 3. navigate into a nested folder (3 breadcrumb crumbs — old crumbsOf crashed here)
    await page.locator('main button:has-text("sub")').first().click();
    await expectVisible(main().locator('button:has-text("inner.txt")'), "nested folder grid");
    await expectVisible('main >> text=C:', "drive crumb");

    // 4. open the nested file and check the preview content
    await page.locator('main button:has-text("inner.txt")').first().click();
    await expectVisible("text=مسار متداخل يعمل بدون انهيار", "text preview");

    // 5. back navigation: file -> sub -> Demo -> home (stack, no ping-pong)
    await blur();
    await page.keyboard.press("Escape");
    await expectVisible(main().locator('button:has-text("inner.txt")'), "back to sub");
    await expectHidden("text=مسار متداخل يعمل بدون انهيار", "preview closed");
    await page.keyboard.press("Escape");
    await expectVisible(main().locator('button:has-text("readme.txt")'), "back to Demo");
    await page.keyboard.press("Escape");
    await expectVisible("text=اسحب أي ملف هنا للمعاينة الفورية", "back home");

    // 6. search box filters recents at home
    await page.locator('input[placeholder*="الأخيرة"]').fill("readm");
    await expectVisible(main().locator('button:has-text("readme.txt")'), "filtered recent");
    await page.locator('input[placeholder*="الأخيرة"]').fill("zzzz");
    await expectVisible("text=لا توجد نتائج مطابقة لبحثك", "no-match message");
    await page.locator('input[placeholder*="الأخيرة"]').fill("");

    // 7. settings page: theme + accent + language (items 3, 4, 10, 11)
    await page.locator('aside button:has-text("الإعدادات")').click();
    await expectVisible('text=المظهر', "settings nav");
    await page.locator('nav >> text=المظهر').click();
    await expectVisible('text=سمة التطبيق', "appearance section");
    await page.locator('button:has-text("نهاري")').click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light", null, { timeout: 5000 });
    await page.locator('button[title="أزرق"]').click();
    await page.waitForFunction(() => document.documentElement.dataset.accent === "blue", null, { timeout: 5000 });
    await page.locator('nav >> text=عام').click();
    await page.locator('button:has-text("English")').click();
    await page.waitForFunction(() => document.documentElement.dir === "ltr" && document.documentElement.lang === "en", null, { timeout: 5000 });
    await expectVisible('main h1:has-text("General")', "english heading");
    // light theme really flipped the document background
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
    if (bg !== "#f6f7fb") throw new Error(`light --bg not applied (got "${bg}")`);
    await page.locator('button:has-text("Close")').click();
    await expectVisible("text=Drop any file here for instant preview", "back home in english");

    // 8. floating preview window (#preview route, items 1, 5, 7, 8)
    // (query string forces a full document load — same-file hash goto would
    //  be a same-document navigation and never re-run the app bootstrap)
    await page.goto("file://" + INDEX + "?fp=1#preview");
    await expectVisible(".fl-root", "floating root");
    await expectVisible('.fl-root input[type="range"]', "opacity slider");
    await page.evaluate(() => window.__firePreview("C:\\Demo\\pic2.png"));
    await expectVisible('.fl-head p[title="pic2.png"]', "floating shows the file");
    await expectVisible('.fl-root [title="التالي"]', "next sibling button");
    await page.locator('.fl-root [title="التالي"]').click();
    await expectVisible('.fl-head p[title="photo.svg"]', "arrow navigates to sibling image");

    if (pageErrors.length) throw new Error("page errors:\n" + pageErrors.join("\n"));
    console.log("SMOKE OK: navigation, back stack, search, thumbnails, settings/theme/lang and floating preview all passed");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
