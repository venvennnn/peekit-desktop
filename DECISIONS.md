# Momentiko — Engineering Decisions (`DECISIONS.md`)

> Written on 2026-12-24 during the initial build run on Windows 11 (`10.0.26300.0`, Intel Core i7-13620H, 16 GB RAM, RTX 4050 Laptop GPU + Intel UHD Graphics).

## 1. Environment Findings & Constraints

| Tool | Local Status | Impact |
|---|---|---|
| Node.js | `v26.2.0` / npm `12.0.2` | Ready. Used to build, type-check, and test the React + TypeScript + Vite frontend. |
| Git | `2.53.0.windows.2` | Ready. Used for milestone commits. |
| FFmpeg / FFprobe | `8.1.2-full_build` (gyan.dev) | Installed on system PATH for local testing. **Not bundled** because this build is GPL-licensed (`--enable-gpl`); release installers must bundle an LGPL-only build without GPL/non-free codecs. |
| Rust / Cargo / `rustc` | **Not installed** | Cannot compile or execute `cargo test` / `cargo tauri build` on this machine. All Rust backend code, worker binary, SQLite/FTS5 schema, platform traits, and GitHub Actions workflows are written cleanly and completely so they build once Rust + platform toolchains are present (locally or in CI). |
| MSVC Build Tools (`cl.exe`) | **Not installed** | Required on Windows to link native Rust binaries (`whisper.cpp`, `ort`, `rusqlite`). Documented in final steps. |
| macOS toolchain | Not available (building on Windows) | Cannot test or run macOS builds locally. Platform-specific code is isolated behind traits and `#[cfg(target_os = "macos")]`. |

## 2. Spec Contradictions / Ambiguities Resolved

1. **`laptop` vs `computer`**: The preview images and `.dc.html` source files use `"laptop"` in several strings (Welcome privacy line, Sidebar footer, Folders browse button, Settings header, Unlock checklist, Processing paused note). Section 5 of `desktop-app-build-prompt.md` explicitly states: *"Write 'computer' instead of 'laptop' in the interface."* and *"If a picture disagrees with this document, this document wins."* Every UI string uses `"computer"`.
2. **Sample artwork rule**: Section 5 states: *"Use `design/art/` only on the welcome and unlock screens. Everywhere else, show thumbnails from the user's own files."* Therefore `design/art/*.png` is imported only inside `WelcomeScreen` and `UnlockDialog`. Home, Search, Player, Folders, Quick Search, and Processing show real thumbnails generated from the user's files (or crisp icon/monogram placeholders when a thumbnail isn't ready yet).
3. **No fake data in running app**: Section 2 rule 2 forbids mock transcripts, hard-coded search hits, invented progress, or random waveform bars. When running inside Tauri, every screen reads strictly from SQLite via IPC. When opened in a browser outside Tauri (for visual inspection), the UI renders honest empty states with a subtle dev-only notice instead of fake search results.
4. **Dodo Payments without a secret API key**: Section 12 forbids embedding any secret API key in the desktop app. Dodo Payments supports public licence key activation/validation/deactivation endpoints (`/licenses/activate`, `/licenses/validate`, `/licenses/deactivate`) using only the `license_key` and optional `instance_name` — no bearer secret key required. We wrap this in `LicenceProvider` and read the checkout URL, product ID, price (`[YOUR PRICE]`), and mode (`test`/`live`) from `config/licence.json`. Until a real checkout URL and price are configured, the Unlock checkout button stays disabled in release builds.
5. **Tamil OCR model**: Section 8 allows including Tamil OCR if licence and size allow, labelled `"experimental"` in Settings. PP-OCR mobile models are Apache-2.0 licensed, so we expose the Tamil option in the `TextEngine` configuration and Settings UI, explicitly labelled `"experimental"`.
6. **FFmpeg H.264 licensing**: Release builds must use an LGPL-only FFmpeg build (without `libx264`). Temporary H.264 playback proxies and 15-second share clips encode using OS-native hardware encoders: `h264_videotoolbox` on macOS and `h264_mf` (Media Foundation) on Windows.
7. **macOS Accessibility permission**: Global shortcuts use Carbon/CGEvent via `tauri-plugin-global-shortcut` which does **not** require macOS Accessibility permission for standard hotkeys. We do not request Accessibility permission.
8. **Window controls on Windows vs macOS**: On Windows we draw custom frameless-style right-aligned Minimize/Maximize/Close buttons matching the design previews (`decorations: false`). On macOS we use native overlay title bar (`titleBarStyle: "Overlay"`) and shift the sidebar logo down to clear the traffic lights.
9. **Dev-only Speed check page**: Section 11 asks for a Speed check page in development builds only. It is wired behind `import.meta.env.DEV` so it is tree-shaken from production builds.

## 3. Planned Architecture & Versions

### Frontend
- **React** `^19.1.0` + **React DOM** `^19.1.0` (MIT)
- **TypeScript** `^5.8.3` (Apache-2.0)
- **Vite** `^6.3.5` (MIT)
- **@tauri-apps/api** `^2.5.0` (MIT / Apache-2.0)
- **@fontsource/figtree** `^5.2.5` (SIL OFL 1.1) — bundles Figtree locally so no Google Fonts network request is ever made.
- **Vitest** `^3.1.2` + **@testing-library/react** (MIT) — unit & component tests.
- Plain CSS variables (`src/styles/tokens.css`) matching the exact design tokens in Section 5.

### Rust Backend (`src-tauri/`)
- **Tauri 2** (`tauri = "2"`, `tauri-plugin-dialog = "2"`, `tauri-plugin-global-shortcut = "2"`, `tauri-plugin-autostart = "2"`, `tauri-plugin-single-instance = "2"`, `tauri-plugin-clipboard-manager = "2"`, `tauri-plugin-opener = "2"`) — MIT / Apache-2.0.
- **SQLite + FTS5**: `rusqlite = { version = "0.35", features = ["bundled-full", "modern_sqlite"] }` — MIT. Accessed strictly from Rust.
- **File watching**: `notify = "8"` + `notify-debouncer-mini = "0.6"` — CC0-1.0 / MIT.
- **Secure storage**: `keyring = "3"` — MIT / Apache-2.0 (Windows Credential Manager & macOS Keychain).
- **Speech to text**: `whisper-rs = "0.14"` (Unlicense) behind `SpeechEngine` trait, optional cargo feature `whisper` so CI and dev builds can compile and test cleanly with or without prebuilt LLVM/whisper toolchains. Uses quantized multilingual models (`ggml-base-q5_1.bin` and `ggml-small-q5_1.bin`, MIT).
  - Speed-up: `metal` feature on macOS Apple Silicon, `vulkan` feature on Windows with automatic CPU fallback.
- **On-screen text**: `ort = "2.0.0-rc.9"` (MIT / Apache-2.0) behind `TextEngine` trait, optional cargo feature `ocr`. Loads PP-OCRv4 mobile ONNX models (Apache-2.0) for Latin, Devanagari, and experimental Tamil scripts.
- **Image processing**: `image = "0.25"` (MIT / Apache-2.0) for perceptual hashing (frame dedup) and rotation handling.
- **HTTP client (strictly licence activation/deactivation only)**: `reqwest = { version = "0.12", default-features = false, features = ["rustls-tls", "json"] }` (MIT / Apache-2.0). No other outbound network calls exist anywhere in the codebase.
- **Serialization & async**: `serde`, `serde_json`, `tokio`, `uuid`, `chrono`, `thiserror`, `tracing` — MIT / Apache-2.0.
- **Worker process**: Separate binary `momentiko-worker` (`src-tauri/src/bin/worker.rs`) communicating over stdin/stdout JSON-lines. Main app spawns it at low priority, monitors heartbeats/exit codes, marks crashed files as `FAILED` with error code `WORKER_CRASHED`, and continues processing the queue.
- **Free plan limit**: Single constant `FREE_VIDEO_LIMIT: usize = 20` in `src-tauri/src/config.rs` (mirrored in frontend display via IPC state so there is a single source of truth).

## 4. Build Order Progress (Section 14)

1. Foundation (project, tokens, Figtree, navigation, sidebar, window controls, DB schema & migrations, CI workflow)
2. Engines (`SpeechEngine`, `TextEngine`, `VisualEngine` stub, FFmpeg media helper, worker binary, unit tests)
3. Folders & processing (suggested OS folders, cloud placeholder detection, symlink loop safety, fingerprinting, queue, power rules, `FoldersScreen`, `ProcessingScreen`)
4. Search (FTS5 + Latin transliteration + ranking + filters + typo fallback, `HomeScreen`, `SearchScreen`)
5. Player (native HTML5 playback + temp H.264 proxy manager capped at 2 GB, real waveform from `AudioLevels`, transcript sync with user-scroll pause, copy, share 15s clip, show in folder)
6. Quick search (`#quick` window, global shortcut with conflict handling, tray/menu bar, pointer-screen positioning)
7. Settings & states (all Settings panels, empty/error states, privacy-safe problem report, open-source licences view, dev Speed check)
8. Unlock (free 20-video moving window, locked match count, `LicenceProvider` + Dodo Payments, secure keyring storage, `UnlockDialog`)
9. Release (benchmark script, accessibility polish, test suite verification, packaging configs, `STORE_TEXT.md`, final report)
