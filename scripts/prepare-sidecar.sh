#!/usr/bin/env bash
# Build peekit-worker and copy it, plus FFmpeg helpers, to the Tauri sidecar names.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="${1:-release}"
TRIPLE="$(rustc -vV | sed -n 's/^host: //p')"
EXT=""
if [[ "$TRIPLE" == *windows* ]]; then
  EXT=".exe"
fi

DIR="$ROOT/src-tauri/binaries"
mkdir -p "$DIR"

# Tauri checks every externalBin before any crate in this package can compile,
# including peekit-worker. Helpers must be in place first.
# Linux is a development host only. Copy the system helpers so local cargo/tauri
# builds can see the sidecar names. Release installers must use the LGPL downloads.
WORKER="$DIR/peekit-worker-${TRIPLE}${EXT}"
# The worker is itself an externalBin. Tauri's build script refuses to compile
# peekit-worker until that sidecar path already exists, so put a placeholder
# there and replace it with the real binary after the build.
if [[ ! -f "$WORKER" ]]; then
  printf 'placeholder\n' > "$WORKER"
  chmod +x "$WORKER" || true
fi

if [[ ! -f "$DIR/ffmpeg-${TRIPLE}${EXT}" || ! -f "$DIR/ffprobe-${TRIPLE}${EXT}" ]]; then
  if [[ "$TRIPLE" == *linux* ]]; then
    FF="$(command -v ffmpeg || true)"
    FP="$(command -v ffprobe || true)"
    if [[ -z "$FF" || -z "$FP" ]]; then
      echo "ffmpeg and ffprobe are required to compile Peekit on this machine." >&2
      exit 1
    fi
    cp "$FF" "$DIR/ffmpeg-${TRIPLE}${EXT}"
    cp "$FP" "$DIR/ffprobe-${TRIPLE}${EXT}"
    chmod +x "$DIR/ffmpeg-${TRIPLE}${EXT}" "$DIR/ffprobe-${TRIPLE}${EXT}"
    echo "Copied system FFmpeg helpers for local Linux development."
  else
    echo "Missing LGPL helpers binaries/ffmpeg-${TRIPLE}${EXT} and binaries/ffprobe-${TRIPLE}${EXT}." >&2
    echo "Run scripts/download-ffmpeg.sh for this platform first." >&2
    exit 1
  fi
fi

FEATURE_ARGS=()
if [[ -n "${CARGO_FEATURES:-}" ]]; then
  FEATURE_ARGS=(--features "$CARGO_FEATURES")
fi

# The cargo binary uses a different name from the sidecar. On Windows, an MSI
# fails if both the cargo output and the sidecar install peekit-worker.exe.
if [[ "$PROFILE" == "release" ]]; then
  cargo build --release --bin peekit-worker-build --manifest-path "$ROOT/src-tauri/Cargo.toml" "${FEATURE_ARGS[@]}"
  SRC="$ROOT/src-tauri/target/release/peekit-worker-build${EXT}"
else
  cargo build --bin peekit-worker-build --manifest-path "$ROOT/src-tauri/Cargo.toml" "${FEATURE_ARGS[@]}"
  SRC="$ROOT/src-tauri/target/debug/peekit-worker-build${EXT}"
fi

if [[ ! -f "$SRC" ]]; then
  echo "Worker binary missing: $SRC" >&2
  exit 1
fi
cp "$SRC" "$WORKER"
chmod +x "$WORKER" || true

echo "Sidecars ready for $TRIPLE"
ls -lh "$DIR"
