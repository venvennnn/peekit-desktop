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
- [x] Step 9: Motion pass against the prototype
- [ ] Step 10: Release (speed, accessibility, tests, installers, store text)

## Verification
- System under test: Ubuntu 24.04.5 LTS x86_64. Windows and macOS have not been run here.
- Worker engines confirmed on generated fixtures: OCR read “Refundable deposit” and “Security deposit 90000”; Whisper returned a spoken line containing “Deposit” with word times; loudness bars were saved.
- Native Peekit window on this Ubuntu machine: search for “deposit” returned real hits in `deposit-sample.mp4` and `deposit-two-moments.mp4`. Result cards showed the frame nearest the match. Opening the 00:04 match played from that second, the clock advanced, and Next match moved the picture to the later deposit frame. Library showed both videos ready.
- Frontend `tsc`, Vitest (8 tests), and Vite production build passed.
- Rust `cargo test --lib`: 13 tests passed.
- GitHub Actions on `348edcc`: Frontend and Desktop (windows) succeeded. Windows produced `Peekit_1.0.0_x64-setup.exe` and `Peekit_1.0.0_x64_en-US.msi`. Desktop (macos) was cancelled because GitHub could not assign a hosted macOS runner. Windows and macOS runtime are still unconfirmed here.
- Motion pass on this Ubuntu machine, native Peekit beside `design/peekit-app.html`: peek, search rearrange, open, leap, wave drag, skim, and quick search matched. Library now keeps finished videos with a tick. Welcome now opens as a peephole and hops along a sound wave. The unlock sheet stays open across refreshes and can be dragged closed.

## Still open
- Step 10: speed measurements, remaining release checks, and store submission.
- A macOS installer still needs a successful GitHub Actions run. The last macOS job never started.
- MSIX packaging, Mac notarization, Dodo checkout URL, price, and the real app identifier remain owner steps.
