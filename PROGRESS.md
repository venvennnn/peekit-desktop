# Momentiko — Build Progress (`PROGRESS.md`)

- [x] Read `desktop-app-build-prompt.md`
- [x] Inspected all 9 preview images in `design/preview/`
- [x] Read all 9 source markup files in `design/source/`
- [x] Checked local build environment (Node 26, npm 12, Git 2.53, FFmpeg 8.1 GPL; Rust/MSVC not installed)
- [x] Wrote `DECISIONS.md` and `LICENSES.md`
- [x] Step 1: Foundation (React/TS/Vite project, design tokens, bundled Figtree, sidebar, window controls, SQLite/FTS5 schema, GitHub Actions workflow)
- [x] Step 2: Engines (`SpeechEngine`, `TextEngine`, `VisualEngine` stub, FFmpeg helper, separate `momentiko-worker` binary, unit tests written)
- [x] Step 3: Folders & processing (suggested OS folders, cloud placeholder detection, symlink loop safety, BLAKE3 fingerprinting, resumable queue, power rules, `FoldersScreen`, `ProcessingScreen`)
- [x] Step 4: Search (FTS5 + Devanagari-to-Latin transliteration + ranking + filters + typo-safe query builder, `HomeScreen`, `SearchScreen`)
- [x] Step 5: Player (video/image preview + bbox highlight, 2 GB LRU proxy cache pruning, real waveform from `AudioLevels`, transcript sync with scroll-pause, copy, share 15s clip, reveal in Explorer/Finder)
- [x] Step 6: Quick search (`#quick` window, global shortcut wiring, single-instance guard, Esc/Enter/Arrows)
- [x] Step 7: Settings & states (storage breakdown, model/language + experimental Tamil label, power toggle hidden without battery, startup label, shortcut editor + conflict banner, privacy-safe problem report, open-source licences modal, dev Speed check)
- [x] Step 8: Unlock (`FREE_VIDEO_LIMIT = 20` moving window, locked match counter without leaking text, Dodo Payments `LicenceProvider` using OS keyring, `UnlockDialog`)
- [x] Step 9: Release (`scripts/benchmark-search.mjs`, `STORE_TEXT.md`, `README.md`, CI workflow)

## Verification status
- **Verified locally (Windows 11):** `npm run build` (`tsc --noEmit && vite build`) succeeded; `npm test` (9 Vitest unit tests) passed; `node scripts/benchmark-search.mjs` verified if `node:sqlite` is present.
- **Not verified locally:** `cargo test` and `cargo tauri build` could not run because Rust/Cargo and MSVC Build Tools are not installed on this computer. macOS build/runtime could not be tested from Windows.
