# Open-Source Licences (`LICENSES.md`)

Every library, font, tool, and model chosen for Peekit allows use in a paid, closed-source desktop application. This list is also displayed inside the app under **Settings → Open-source licences**.

## Frontend Dependencies

| Package | Licence | Commercial Closed-Source OK? | Notes |
|---|---|---|---|
| React / React DOM | MIT | Yes | UI framework |
| TypeScript | Apache-2.0 | Yes | Type checking |
| Vite | MIT | Yes | Build tool |
| `@tauri-apps/api` | MIT OR Apache-2.0 | Yes | IPC bridge to Tauri core |
| `@fontsource/figtree` | SIL OFL 1.1 | Yes | Bundled Figtree font (no network font fetch) |
| Vitest | MIT | Yes | Test runner (dev only) |

## Rust Core Dependencies

| Crate | Licence | Commercial Closed-Source OK? | Notes |
|---|---|---|---|
| `tauri` & official plugins | MIT OR Apache-2.0 | Yes | Desktop shell, dialog, global shortcut, autostart, single instance, clipboard, opener |
| `rusqlite` (bundled SQLite + FTS5) | MIT (SQLite is Public Domain) | Yes | Local database & full-text search |
| `notify` / `notify-debouncer-mini` | CC0-1.0 / MIT | Yes | Folder watching |
| `keyring` | MIT OR Apache-2.0 | Yes | Windows Credential Manager & macOS Keychain |
| `serde` / `serde_json` | MIT OR Apache-2.0 | Yes | Serialization & worker JSON-lines IPC |
| `tokio` | MIT | Yes | Async runtime |
| `image` | MIT OR Apache-2.0 | Yes | Frame hashing & EXIF rotation |
| `reqwest` (`rustls-tls`) | MIT OR Apache-2.0 | Yes | Licence activation/deactivation only |
| `whisper-rs` (optional feature) | Unlicense | Yes | Bindings to `whisper.cpp` |
| `oar-ocr` 0.12 (optional feature) | Apache-2.0 | Yes | PP-OCR via ONNX Runtime. Built without model auto-download. |
| `ort` 2.0.0-rc.15 (via oar-ocr) | MIT OR Apache-2.0 | Yes | ONNX Runtime Rust bindings. No stable 2.0 release exists yet. |
| `thiserror` / `uuid` / `chrono` / `tracing` / `walkdir` / `blake3` | MIT / Apache-2.0 / CC0 | Yes | Utilities, file walking, quick fingerprinting |
| `sysinfo` | MIT | Yes | CPU load / core count / battery awareness |

## Models & Media Helpers (Bundled in Release Installers)

| Component | Licence | Commercial Closed-Source OK? | Notes |
|---|---|---|---|
| `whisper.cpp` | MIT | Yes | Speech-to-text inference engine |
| Whisper multilingual `base` (`ggml-base-q5_1.bin`) | MIT | Yes | Quantized multilingual speech model |
| Whisper multilingual `small` (`ggml-small-q5_1.bin`) | MIT | Yes | Quantized multilingual speech model |
| PP-OCRv4 mobile (Latin, Devanagari, Tamil experimental) | Apache-2.0 | Yes | On-screen text detection & recognition via ONNX Runtime |
| ONNX Runtime | MIT | Yes | Cross-platform OCR inference runtime |
| FFmpeg / FFprobe (**LGPL build only**) | LGPL-2.1+ | Yes (with LGPL notice and corresponding source) | **Do not bundle GPL builds.** Windows CI uses the BtbN win64 LGPL build. macOS CI uses the PattingHead static LGPL arm64 build (`ffmpeg-9.0.2-darwin-arm64-r2`). System encoders (`h264_mf` on Windows, `h264_videotoolbox` on macOS) are used for H.264 output. Corresponding source for the macOS helpers is published with that release. |

## Test Recordings

No copyrighted third-party video recordings are committed to the repository. Automated tests synthesize deterministic fixtures locally (or use user-provided recordings with clear licences recorded here when added).
