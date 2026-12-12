# ALG-FASTLOCK

> معاينة فورية للملفات — تطبيق سطح مكتب يحاكي تجربة Windows 11 مع معاينة فورية للملفات.

ALG-FASTLOCK is a Windows 11–style desktop/file-preview simulator built with
React + Vite + Tailwind. This repository wraps it as a **native Windows desktop
app** (Electron) and ships a **professional NSIS installer**, all produced
automatically by GitHub Actions.

## Project layout

```
src/                     React + Vite + Tailwind app source
assets/                  Brand source art (icon.png, banner.png)
build/                   Electron-builder resources
  ├─ icon.ico            Multi-size app/installer icon (generated)
  ├─ installerHeader.bmp NSIS page header  (150×57)
  ├─ installerSidebar.bmp NSIS welcome/finish sidebar (164×314)
  └─ license.txt         End-user license agreement
electron/
  └─ main.js             Electron desktop shell
electron-builder.yml     Packaging / installer configuration
.github/workflows/build.yml   Builds the Windows EXE + installer on every tag / dispatch
```

## Brand assets

- **Logo / App icon** — `assets/icon.png` (1024×1024, transparent) and the
  generated multi-resolution `build/icon.ico`.
- **Installer artwork** — `assets/banner.png` is the source for the NSIS
  sidebar/header bitmaps in `build/`.

## Local development

```bash
npm install            # install web + desktop dependencies
npm run dev            # run the web app (Vite dev server)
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

## Installer features

- Assisted NSIS installer with **install-folder selection** and per-user/machine mode.
- **Desktop** and **Start Menu** shortcuts (`ALG-FASTLOCK`).
- Branded installer **icon**, header, and welcome/sidebar artwork.
- Bundled **EULA** page.

## Notes

- The app loads its web fonts and desktop wallpaper from public CDNs; an internet
  connection gives the best visual result. The app logic itself runs fully offline.
- The build is currently **unsigned**; Windows SmartScreen may show a warning on
  first run. Add a code-signing certificate via `electron-builder` `win.sign` to
  remove it.
