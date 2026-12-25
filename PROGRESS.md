# Peekit — Build Progress (`PROGRESS.md`)

Resume from the first unchecked item.

- [x] Read `peekit-desktop-prompt.md`
- [x] Read `design/source/app.js`, `design/source/src.html`, preview images
- [x] Wrote `DECISIONS.md` plan
- [x] Step 1: Foundation (project, theme, springs, character, navigation, window behaviour, database, CI)
- [x] Step 2: Engines (FFmpeg, Whisper, OCR in worker, tests on short licensed recordings)
- [x] Step 3: Folders and processing (picker, watcher, resumable queue, power rules, Library)
- [x] Step 4: Search (index, ranking, filters, Search page, card motion, skim)
- [x] Step 5: Player (open/close, playback, proxies, wave, transcript, copy, share)
- [x] Step 6: Quick search (shortcut, small window, tray / menu bar)
- [x] Step 7: Settings and empty/error states
- [x] Step 8: Unlock (free window, locked matches, licence keys)
- [ ] Step 9: Motion pass against the prototype
- [ ] Step 10: Release (speed, accessibility, tests, installers, store text)

## Verification
- System under test: Ubuntu 24.04.5 LTS x86_64. Windows and macOS have not been run here.
- Worker engines confirmed on generated fixtures: OCR read “Refundable deposit” and “Security deposit 90000”; Whisper returned a spoken line containing “Deposit” with word times; loudness bars were saved.
- Native Peekit window on this Ubuntu machine: welcome, Library folder switches, processing `deposit-sample.mp4`, search for “deposit”, and opening the player at 00:00 all ran against the real index.
- Frontend `tsc`, Vitest (5 tests), and Vite production build passed.
- Rust `cargo test --lib`: 11 tests passed.
- GitHub Actions on `7f5eb34` failed before compile: Windows Git Bash had no `unzip`, and macOS `cargo test` required the `peekit-worker` sidecar. The follow-up build prepares those helpers and downloads the OCR models from working URLs.

## Still open
- Motion is started (search docking, peek, card springs, player open path, welcome hop, unlock drag) and still needs a side-by-side pass against `design/peekit-app.html`.
- Installers were not built on this Linux machine. GitHub Actions is set up for unsigned Windows and macOS builds.
- Speed numbers were not measured.
- MSIX packaging, Mac notarization, Dodo checkout URL, price, and the real app identifier remain owner steps.
