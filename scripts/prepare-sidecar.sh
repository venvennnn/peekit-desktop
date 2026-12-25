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

if [[ "$PROFILE" == "release" ]]; then
  cargo build --release --bin peekit-worker --manifest-path "$ROOT/src-tauri/Cargo.toml"
  SRC="$ROOT/src-tauri/target/release/peekit-worker${EXT}"
else
  cargo build --bin peekit-worker --manifest-path "$ROOT/src-tauri/Cargo.toml"
  SRC="$ROOT/src-tauri/target/debug/peekit-worker${EXT}"
fi

if [[ ! -f "$SRC" ]]; then
  echo "Worker binary missing: $SRC" >&2
  exit 1
fi
cp "$SRC" "$DIR/peekit-worker-${TRIPLE}${EXT}"
chmod +x "$DIR/peekit-worker-${TRIPLE}${EXT}" || true

echo "Sidecars ready for $TRIPLE"
ls -lh "$DIR"
