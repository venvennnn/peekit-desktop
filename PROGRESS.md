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
- Native Peekit window on this Ubuntu machine: search for “deposit” returned real hits in `deposit-sample.mp4` and `deposit-two-moments.mp4`. Result cards showed the frame nearest the match. Opening the 00:04 match played from that second, the clock advanced, and Next match moved the picture to the later deposit frame. Library showed both videos ready.
- Frontend `tsc`, Vitest (7 tests), and Vite production build passed.
- Rust `cargo test --lib`: 13 tests passed.
- GitHub Actions on `2e6e37e` compiled and passed Rust tests on Windows and macOS. Windows NSIS finished, then the MSI failed because `peekit-worker.exe` was installed twice. macOS compiled the app, then signing failed because the Apple certificate secret was blank. Those packaging steps are being corrected. Windows and macOS runtime are still unconfirmed here.

## Still open
- Motion is started (search docking, peek, card springs, player open path, leap, skim wave, welcome hop, unlock drag) and still needs a full side-by-side pass against `design/peekit-app.html`.
- Installers were not built on this Linux machine. GitHub Actions is set up for unsigned Windows and macOS builds.
- Speed numbers were not measured.
- MSIX packaging, Mac notarization, Dodo checkout URL, price, and the real app identifier remain owner steps.
