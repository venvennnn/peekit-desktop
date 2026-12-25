#!/usr/bin/env bash
# Fetch LGPL FFmpeg/FFprobe helpers for the target platform.
# Do not use GPL builds in release installers.
set -euo pipefail
PLATFORM="${1:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/src-tauri/binaries"
mkdir -p "$DIR"

if [[ "$PLATFORM" == "windows" ]]; then
  TMP="$(mktemp -d)"
  curl -fsSL -o "$TMP/ffmpeg.zip" "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip"
  unzip -q "$TMP/ffmpeg.zip" -d "$TMP"
  FF="$(find "$TMP" -name ffmpeg.exe | head -1)"
  FP="$(find "$TMP" -name ffprobe.exe | head -1)"
  cp "$FF" "$DIR/ffmpeg-x86_64-pc-windows-msvc.exe"
  cp "$FP" "$DIR/ffprobe-x86_64-pc-windows-msvc.exe"
elif [[ "$PLATFORM" == "macos" ]]; then
  echo "Place LGPL ffmpeg and ffprobe for macOS into src-tauri/binaries/ before a signed release."
  echo "CI will still produce an unsigned app if those helpers are absent; playback then uses the system PATH during development only."
else
  echo "Unknown platform: $PLATFORM" >&2
  exit 1
fi
