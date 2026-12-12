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
  - PDF (Chromium's built-in viewer)
  - Video / Audio (native playback)
  - Archives — ZIP, 7z, RAR (v4 & v5), TAR, GZ, BZ2, XZ, CAB, ISO listings
    (libarchive compiled to WebAssembly — no external tools required)
  - Code / Text (syntax-highlighted)
  - Folders — navigate the real filesystem
- **Fully offline** — fonts (Cairo + JetBrains Mono), archive engine and all
  assets are bundled locally; the app makes zero network requests.
- **Windows integration**
  - Appears in the **taskbar** and **system tray** (real notification-area icon)
  - **Jump List** with recent documents
  - **File associations** so it shows in "Open with" for images, PDF, video, audio,
    archives, text, Office and code files
  - **Single-instance** — a second launch focuses the running window
  - Global shortcut **Ctrl + Alt + Space** to show/hide the window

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
  ├─ main.cjs            Electron shell: real FS access, tray, IPC, associations
  ├─ preload.cjs         Secure bridge to the renderer
  └─ icon.ico            Tray icon
electron-builder.yml     Packaging / installer configuration
.github/workflows/build.yml   Builds the Windows EXE + installer on every tag / dispatch
```

## Local development

```bash
npm install            # install web + desktop dependencies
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
