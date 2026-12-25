# Momentiko

Search inside your videos, screen recordings, and images — completely offline on **Windows** and **macOS**.

## Run the frontend locally
```bash
npm install
npm run dev      # Vite dev server at http://localhost:1420
npm run build    # Type-check + production bundle
npm test         # Vitest unit tests
```

## Run the full desktop app (Tauri 2)

### Prerequisites
- **Node.js** 20+
- **Rust** (`rustup`)
- **Windows:** Visual Studio Build Tools with C++ workload (for native crates and MSVC linking)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **LGPL FFmpeg / FFprobe** placed in `src-tauri/binaries/` (do **not** bundle GPL builds)
- **Bundled models** placed in `src-tauri/models/` (`ggml-base-q5_1.bin`, `ggml-small-q5_1.bin`, PP-OCRv4 ONNX files)

### Launch
```bash
npx @tauri-apps/cli dev
```

### Build installers
```bash
# Windows (NSIS/MSI)
npx @tauri-apps/cli build --bundles nsis,msi

# macOS (DMG)
npx @tauri-apps/cli build --bundles dmg
```

## Configuration
- **Licence & pricing:** Edit `config/licence.json` (`priceLabel`, `checkoutUrl`, `productId`, `mode`). No secret API key belongs in the app.
- **Documentation:** See `DECISIONS.md`, `LICENSES.md`, `PROGRESS.md`, and `STORE_TEXT.md`.
