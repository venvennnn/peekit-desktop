# Peekit

Search inside your videos, screen recordings, and images — completely offline on **Windows** and **macOS**.

App identifier: `com.example.peekit` (replace this before shipping).

## Run the frontend locally
```bash
npm install
npm run dev      # Vite dev server at http://localhost:1420
npm run build    # Type-check + production bundle
npm test         # Vitest unit tests
```

## What was confirmed
This repository was built and run on Ubuntu 24.04.5 LTS x86_64. Windows and macOS runtime behaviour has not been confirmed here.

## Run the full desktop app (Tauri 2)

### Prerequisites
- **Node.js** 20+
- **Rust** 1.92 or later
- **Windows:** Visual Studio Build Tools with C++ workload
- **macOS:** Xcode Command Line Tools
- **LGPL FFmpeg / FFprobe** placed in `src-tauri/binaries/` (do **not** bundle GPL builds)
- **Bundled models** in `src-tauri/models/` (`bash scripts/download-models.sh`)
- **Worker sidecar** (`bash scripts/prepare-sidecar.sh release`)

### Launch
```bash
bash scripts/download-models.sh
bash scripts/prepare-sidecar.sh debug
npx @tauri-apps/cli dev
```

### Build installers
```bash
# Windows (NSIS/MSI). MSIX for the Microsoft Store is produced from the same tree after signing setup.
npx @tauri-apps/cli build --bundles nsis,msi

# macOS (DMG)
npx @tauri-apps/cli build --bundles dmg
```

## Configuration
- **Licence & pricing:** Edit `config/licence.json` (`priceLabel`, `checkoutUrl`, `productId`, `mode`). No secret API key belongs in the app.
- **Documentation:** See `DECISIONS.md`, `LICENSES.md`, `PROGRESS.md`, and `STORE_TEXT.md`.
