# ALG-FASTLOCK

> معاينة فورية للملفات — تطبيق ويندوز حقيقي يفتح أي ملف على جهازك ويعرضه فوراً.

ALG-FASTLOCK is a **real Windows desktop application** (built with Electron) that
opens **any file on the user's machine** and previews it instantly. It is not a
simulated desktop — it integrates with Windows: taskbar, system tray, Jump List
recents, and file-type associations ("Open with ALG-FASTLOCK").

## What it does

- **Opens real files** — browse via the built-in explorer, the Open dialog, drag & drop,
  or double-click a file (file associations).
- **Instant preview** of:
  - Images (PNG/JPG/WEBP/GIF/BMP/ICO/SVG/AVIF/TIFF) with zoom controls
  - PDF (Chromium's built-in viewer with page navigation + Ctrl+F search, plus
    a fullscreen toggle)
  - Video / Audio (native playback)
  - **Office**: DOCX (rendered to HTML, sanitized), XLSX (sheet tabs + table),
    PPTX (per-slide text) — parsed locally by mammoth / read-excel-file / OOXML
  - **Archives** — ZIP, 7z, RAR (v4 & v5), TAR, GZ, BZ2, XZ, CAB, ISO, ZST,
    TAR.ZST (libarchive WASM + Node's built-in zstd — no external tools, fully offline)
    - live search inside the archive
    - **CRC integrity check** on every entry
    - **export the contents list** to CSV
    - **select & extract** entries to any folder
    - **click any entry to preview it instantly** (extracts to a temp file)
  - Code / Text with **reading mode** (font size + dark/light/sepia themes)
  - Folders — grid view with image thumbnails or a **virtualized list** that
    stays smooth with thousands of files

## v1.3.0 highlights

- **Floating preview window** — a separate frameless, always-on-top window:
  open a file (or press the global **Ctrl+Alt+Space** quick-preview hotkey) and
  it appears there instantly; ←/→ move between folder images, +/- zoom,
  drag & drop a file onto it, pin it, set its opacity, and choose one of five
  floating themes (Glass / Minimal / Neon / Paper / Matte Black). Position and
  per-type sizes are remembered.
- **Tray / minimize behavior** — closing the window keeps the app running in
  the tray; configurable close behavior (tray / hide / real exit) and optional
  start-with-Windows.
- **Full settings page** — 7 sections (General, Appearance, Behavior, Windows
  integration, Updates, Privacy, About): dark/light/system theme, six accent
  colors, **Arabic/English UI with automatic RTL/LTR**, global hotkey, thumbnail
  cache, export/import settings as JSON, privacy center (clear recents,
  thumbnails, logs, floating state), error log with a copy-ready report, and
  GitHub release checks.
- **Thumbnail cache** — grids open instantly even with thousands of images
  (256px JPEG cache on disk).
- **Focus mode** — hide the sidebar and go fullscreen for long content.
- **Productivity**
  - instant **search + type filters + sort** (name/size/date) in every folder
  - **pinned favorites** in the sidebar (persisted locally)
  - **session restore** — reopens your last previewed file on launch
  - full **keyboard shortcuts**: `Ctrl+O` file, `Ctrl+E` folder, `Ctrl+F` search,
    `Esc` back, `←/→` sibling files, `Enter` open, `Ctrl +/-` reading size
  - **copy path**, pin, show-in-folder actions in the detail panel
- **Fully offline** — fonts (Cairo + JetBrains Mono), archive engine and all
  assets are bundled locally; the app makes zero network requests.
- **Windows integration**
  - Appears in the **taskbar** and **system tray** (real notification-area icon)
  - **Jump List** with recent documents
  - **File associations** so it shows in "Open with" for images, PDF, video, audio,
    archives, text, Office and code files
  - optional **Explorer context menu** ("معاينة بـ ALG-FASTLOCK") — per-user
    registry keys, toggled from Settings, no admin rights
  - **"reset to Windows defaults"** button (opens the Default apps settings)
  - native **toast notifications** (extraction, integrity, big files)
  - optional **manual update check** (never runs by itself — offline-safe)
  - **Single-instance** — a second launch focuses the running window
  - Global shortcut **Ctrl + Alt + Space** to show/hide the window
- **Builds**: NSIS installer + **portable EXE** (runs without installing)
- **Tests**: `npm test` — 24 automated tests cover the IPC bridge contract and
  the archive/office engines (run in CI before every build)

## Project layout

```
src/                     React + Vite + Tailwind app (real file-previewer UI)
assets/                  Brand source art (icon.png, banner.png)
build/                   Electron-builder resources
  ├─ icon.ico            Multi-size app/installer icon
  ├─ installerHeader.bmp NSIS page header  (150×57)
  ├─ installerSidebar.bmp NSIS welcome/finish sidebar (164×314)
  └─ license.txt         End-user license agreement
electron/
  ├─ main.cjs            Electron shell: real FS access, tray, IPC, associations,
  │                       settings store, error log, close-behavior, hotkey wiring
  ├─ preload.cjs         Secure bridge to the renderer
  ├─ settings.cjs        Persistent settings store (sanitize + deep-merge) — unit-tested
  ├─ previewWin.cjs      Floating preview window controller (pin/opacity/bounds)
  ├─ hotkey.cjs          Global quick-preview hotkey (SendKeys + clipboard grab)
  ├─ files.cjs           FS reads, thumbnails + fastlock:// streaming (unit-tested)
  ├─ archives.cjs        Archive engine (libarchive WASM + Node zstd) — unit-tested
  ├─ office.cjs          DOCX/XLSX/PPTX parsers (mammoth / read-excel-file / OOXML)
  └─ icon.ico            Tray icon
src/
  ├─ i18n.ts             Arabic/English dictionaries (RTL/LTR aware)
  ├─ settings.tsx        Settings React context provider
  ├─ SettingsPage.tsx    Full settings page (7 sections)
  └─ Floating.tsx        Floating-window renderer route (#preview)
tests/                   node:test suite + binary fixtures (zip/7z/rar/zst/office)
electron-builder.yml     Packaging / installer / portable / publish configuration
.github/workflows/build.yml   Tests + builds the Windows EXE/installer/portable on tags
```

## Local development

```bash
npm install            # install web + desktop dependencies
npm test               # run the automated test suite (IPC + engines)
npm run dev            # run the web UI (Vite dev server)
npm run build          # build the single-file web bundle into dist/
npm run electron:dev   # run the desktop app (needs the dist/ build first)
```

## Build the Windows EXE + installer

Through GitHub Actions (recommended — produces a signed-ready NSIS installer):

```bash
git tag v1.0.0
git push origin v1.0.0      # -> builds EXE + installer and creates a GitHub Release
```

Or trigger manually from the **Actions → Build Windows EXE & Installer** workflow.
Artifacts (`ALG-FASTLOCK-Setup-<version>.exe`) are uploaded to the run and, on a
tag push, attached to a GitHub Release.

To build locally (requires Windows + Node 22):

```bash
npm ci
npm run build
npm run dist:win        # outputs to release/
```

## Notes

- The app reads the user's real files through a privileged `fastlock://` protocol and
  standard Electron dialogs — nothing is uploaded; everything runs locally.
- The build is currently **unsigned**; Windows SmartScreen may warn on first run.
  Add a code-signing certificate via `win.sign` in `electron-builder.yml` to remove it.
- Registering file associations sets ALG-FASTLOCK as the default handler for those
  types; change or remove `fileAssociations` in `electron-builder.yml` if you prefer
  it to only appear in "Open with".
