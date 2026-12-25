#!/usr/bin/env bash
# Fetch LGPL FFmpeg/FFprobe helpers for the target platform.
# Do not use GPL builds in release installers.
set -euo pipefail
PLATFORM="${1:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/src-tauri/binaries"
mkdir -p "$DIR"

extract_zip() {
  local zip="$1" dest="$2"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q "$zip" -d "$dest"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m zipfile -e "$zip" "$dest"
  elif command -v python >/dev/null 2>&1; then
    python -m zipfile -e "$zip" "$dest"
  else
    echo "Need unzip or Python to unpack $zip" >&2
    exit 1
  fi
}

if [[ "$PLATFORM" == "windows" ]]; then
  TMP="$(mktemp -d)"
  curl -fL --retry 4 --retry-delay 2 -o "$TMP/ffmpeg.zip" \
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip"
  extract_zip "$TMP/ffmpeg.zip" "$TMP"
  FF="$(find "$TMP" -name ffmpeg.exe | head -1)"
  FP="$(find "$TMP" -name ffprobe.exe | head -1)"
  if [[ -z "$FF" || -z "$FP" ]]; then
    echo "LGPL Windows FFmpeg archive did not contain ffmpeg.exe and ffprobe.exe" >&2
    exit 1
  fi
  cp "$FF" "$DIR/ffmpeg-x86_64-pc-windows-msvc.exe"
  cp "$FP" "$DIR/ffprobe-x86_64-pc-windows-msvc.exe"
elif [[ "$PLATFORM" == "macos" ]]; then
  TMP="$(mktemp -d)"
  ARCHIVE="ffmpeg-9.0.2-darwin-arm64.tar.xz"
  URL="https://github.com/PattingHead/cutdone-ffmpeg/releases/download/ffmpeg-9.0.2-darwin-arm64-r2/${ARCHIVE}"
  EXPECTED="085708724d0ed22e5c01b0cdceb993cfcb819edc75163fae9a635cfc393a6757"
  curl -fL --retry 4 --retry-delay 2 -o "$TMP/$ARCHIVE" "$URL"
  if command -v shasum >/dev/null 2>&1; then
    ACTUAL="$(shasum -a 256 "$TMP/$ARCHIVE" | awk '{print $1}')"
  else
    ACTUAL="$(sha256sum "$TMP/$ARCHIVE" | awk '{print $1}')"
  fi
  if [[ "$ACTUAL" != "$EXPECTED" ]]; then
    echo "macOS FFmpeg archive hash mismatch: $ACTUAL" >&2
    exit 1
  fi
  tar -xJf "$TMP/$ARCHIVE" -C "$TMP"
  if [[ ! -x "$TMP/ffmpeg" || ! -x "$TMP/ffprobe" ]]; then
    chmod +x "$TMP/ffmpeg" "$TMP/ffprobe" || true
  fi
  if [[ ! -f "$TMP/ffmpeg" || ! -f "$TMP/ffprobe" ]]; then
    echo "LGPL macOS FFmpeg archive did not contain ffmpeg and ffprobe" >&2
    exit 1
  fi
  cp "$TMP/ffmpeg" "$DIR/ffmpeg-aarch64-apple-darwin"
  cp "$TMP/ffprobe" "$DIR/ffprobe-aarch64-apple-darwin"
  chmod +x "$DIR/ffmpeg-aarch64-apple-darwin" "$DIR/ffprobe-aarch64-apple-darwin"
else
  echo "Unknown platform: $PLATFORM" >&2
  exit 1
fi
