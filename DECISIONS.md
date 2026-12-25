# Peekit — Engineering Decisions (`DECISIONS.md`)

Written on 2026-12-25 during the Peekit rebuild. The previous workspace held an unfinished Momentiko skeleton (different design, worker that probed files and marked them done without transcribing). This run replaces that with Peekit, matching `peekit-desktop-prompt.md` and `design/peekit-app.html`.

## 1. Environment

This computer is **Ubuntu 24.04.5 LTS x86_64** (Linux 6.12), not Windows or macOS. Linux is out of scope for version 1. I can compile, run unit tests, and exercise the UI here. I cannot honestly claim Windows or macOS runtime behaviour from this machine. GitHub Actions is set up to build unsigned installers on `windows-latest` and `macos-latest`.

| Tool | Status |
|---|---|
| Node.js | v22.24.0 |
| Rust | 1.101.0 (required: Tauri 2.13.1 MSRV 1.92) |
| FFmpeg | System 6.1.1 is a **GPL** Ubuntu build. Used only for local development. Release installers must bundle an **LGPL** FFmpeg/FFprobe without GPL or non-free parts. |
| WebKitGTK | 4.1, for running the Tauri window on this Linux machine |

## 2. Spec notes and how they are handled

1. **App identifier.** The prompt still says `[YOUR APP ID]`. The identifier is `com.example.peekit`, defined once in `src-tauri/tauri.conf.json`.
2. **Linux.** Version 1 targets Windows 11 x64 and macOS 13+ Apple silicon. Linux support exists only so this build machine can run the app. Suggested folders on Linux use Videos, Pictures, Downloads, Documents when those directories exist.
3. **Prototype vs prompt.** The prototype includes sample videos, phone layout, a Desktop/Phone/Welcome review bar, guessed word timings, formula waveforms, and “opens in the real app” toasts. The prompt wins: real user files, desktop layout only, real timings and loudness, real actions.
4. **Welcome art.** Only `call` is used on the welcome screen. Unlock uses `paint`, `pasta` and `router`. Those drawings never appear as if they were the user’s videos.
5. **Tamil OCR.** PP-OCRv4 Tamil mobile (`ta_PP-OCRv4_rec_mobile.onnx`, Apache-2.0, ~22 MB) is bundled and labelled **experimental** in Settings.
6. **Dodo Payments.** Activate / validate / deactivate are public endpoints and need no secret API key. Checkout URL and price live in `config/licence.json`. Until those are filled in, the checkout button stays disabled in release builds and the price shows `[YOUR PRICE]`.
7. **Activation response.** Dodo returns the instance id as `id` (`lki_…`). That value is stored for deactivation.
8. **macOS Accessibility.** Global shortcuts use Tauri’s global-shortcut plugin. Accessibility permission is not requested.
9. **Network.** The only outbound request is licence activate/deactivate/validate. Fonts are bundled. Models ship with the installer. `oar-ocr` is built **without** `auto-download`.
10. **OCR crate.** The prompt asks for PP-OCR mobile models through ONNX Runtime. `oar-ocr` 0.12.0 (Apache-2.0) runs those ONNX models locally. Models and dictionaries are loaded from the app bundle, never fetched at runtime.
11. **`ort` has no 2.0 stable.** `oar-ocr` 0.12.0 pins `ort = 2.0.0-rc.15`, which is the current ONNX Runtime binding. Recorded here because the prompt asked for latest stable; there is no stable `ort` 2.0.
12. **TypeScript 7.** Latest stable is 7.1.2. If the React/Vite toolchain rejects it, the project will pin the newest TypeScript that type-checks and this file will say so.
13. **Speed numbers.** No performance figure is reported unless it was measured on a named computer.
14. **FFmpeg H.264.** Temporary playback copies and 15-second share clips encode with `h264_videotoolbox` on Mac and `h264_mf` on Windows. Linux development uses `libx264` only when the system encoder path is unavailable, and that path is not a release target.
15. **Windows 10 / Intel Mac.** No special cases were added. They are untested.
16. **Suggested folders start switched off.** They are listed on Library so the user can turn them on. Peekit does not index Videos, Pictures, Downloads or Documents until that happens.
17. **Linux folder suggestions.** This development machine had no XDG Videos/Pictures folders, so Linux suggestions also fall back to `~/Videos`, `~/Pictures`, `~/Downloads` and `~/Documents` when those directories exist.
18. **Asset URLs.** The Tauri web view loads local thumbnails and videos from `http://asset.localhost`. The content security policy allows that origin, plus `https://asset.localhost` and `asset:`.
19. **Sidecars.** Tauri will not compile unless `peekit-worker`, `ffmpeg` and `ffprobe` exist under `src-tauri/binaries/` with the target-triple suffix. The worker is itself one of those sidecars, so CI places a placeholder worker file, builds the real worker, then replaces the placeholder. LGPL helpers are downloaded before that build. Git Bash on the Windows runner has no `unzip`, so the Windows helper script unpacks with Python when needed.
20. **macOS FFmpeg.** The unsigned macOS build bundles the static LGPL arm64 helpers from `PattingHead/cutdone-ffmpeg` release `ffmpeg-9.0.2-darwin-arm64-r2`, checked by SHA-256. Intel Mac helpers are not produced in this workflow.
21. **OCR downloads.** ModelScope paths used earlier returned 404. CI now fetches the same PP-OCR mobile files from the Hugging Face mirror `DjB314/RapidOCR` (`v3.9.2`). The Devanagari mobile export on that mirror is the public RapidOCR file; a previously downloaded local copy differed by a few kilobytes and is left in place on this machine because the download script skips files that already exist.
22. **Spoken language auto.** Whisper’s `detect_language` flag stops after naming the language and returns no transcript. Automatic mode now sets the language to `auto` and leaves detection-only off, so the default setting still writes spoken words.
23. **Graphics card fallback.** The macOS build enables whisper.cpp Metal. If the model cannot load on the graphics card, Peekit loads it again on the processor. The Windows Vulkan backend needs the Vulkan SDK at compile time, and that SDK is not assumed on the GitHub Windows runner, so the Windows CI build stays on the processor until that toolchain is added.
24. **Search cards.** A result card shows the stored preview frame nearest the best spoken or on-screen match. Filename rows are indexed once per file. Filename hits are left out of the time chips.
25. **Player still frame.** Until the video can paint, the player shows the stored preview nearest the opening second. On this Ubuntu machine the system WebKit had no H.264 decoder until `gstreamer1.0-libav` was installed for local testing. That package is not part of the Windows or macOS app.
26. **Worker binary name.** The cargo binary is `peekit-worker-build`, then copied to the sidecar name `peekit-worker`. A Windows MSI fails if both files install `peekit-worker.exe`.
27. **Unsigned CI builds.** Blank Apple signing secrets are removed before `tauri build`. A blank certificate makes the macOS bundler try to sign and fail.
28. **Welcome wave.** The welcome sound wave uses the prototype drawing formula. It is part of the welcome illustration, not loudness from a user's video.
29. **Speed check memory.** The development speed check reports the app process peak resident memory measured during the run.
30. **Folder picker.** The folder and video pickers run off the window thread. A blocking picker on that thread froze the Peekit window on this Ubuntu machine after Add a folder.

## 3. Libraries and models

See `LICENSES.md`. Planned versions:

- Tauri 2.13.1, `@tauri-apps/api` 2.13.0, `@tauri-apps/cli` 2.13.1
- React 19.3.1, Vite 8.4.6, TypeScript 7.1.2
- whisper-rs 0.16.0 with `ggml-base-q5_1.bin` and `ggml-small-q5_1.bin` (MIT)
- Silero VAD `ggml-silero-v5.1.2.bin` for whisper.cpp VAD
- PP-OCRv4 mobile det + latin / Devanagari / Tamil rec (Apache-2.0)
- rusqlite with bundled SQLite and FTS5
- notify 8 for folder watching

## 4. Architecture

- One Tauri app, React UI, SQLite only from Rust.
- `peekit-worker` is a separate process. Speech and OCR run there. A crash marks the file `FAILED` / `WORKER_CRASHED` and the queue continues.
- Platform traits: `SpeechEngine`, `TextEngine`, `PowerStatus`, `SystemShell`, `LicenceProvider`. `VisualEngine` is an empty interface and is not shown in the UI.
- Free plan limit is `FREE_VIDEO_LIMIT = 20` in `src-tauri/src/config.rs`.
- Springs live outside React state. Animation frames write DOM styles directly.

## 5. Test media

No user recordings were provided. Automated tests use generated fixtures, labelled as sample data:

- Speech: eSpeak NG synthesis of known English sentences, written to `testdata/` at test time.
- On-screen text: FFmpeg `drawtext` frames with known strings.
- Search ranking tests insert labelled rows into an in-memory database.

Where each fixture came from is listed in `LICENSES.md`.
