#!/usr/bin/env bash
# Download the speech and OCR models that ship inside the installer.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/src-tauri/models"
mkdir -p "$DIR"

fetch() {
  local url="$1" dest="$2"
  if [[ -f "$dest" ]]; then
    echo "have $(basename "$dest")"
    return
  fi
  echo "get $(basename "$dest")"
  curl -fsSL "$url" -o "$dest"
}

HF="https://huggingface.co"
fetch "$HF/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin" "$DIR/ggml-base-q5_1.bin"
fetch "$HF/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin" "$DIR/ggml-small-q5_1.bin"
fetch "$HF/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin" "$DIR/ggml-silero-v5.1.2.bin"

# PP-OCR mobile ONNX exports used by oar-ocr. These URLs are the public model files.
OCR="https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.4.0/onnx"
fetch "$OCR/PP-OCRv4/ch_PP-OCRv4_det_infer.onnx" "$DIR/ch_PP-OCRv4_det_infer.onnx" || true
fetch "https://github.com/GreatV/oar-ocr/releases/download/v0.3.0/latin_PP-OCRv3_rec_mobile.onnx" "$DIR/latin_PP-OCRv3_rec_mobile.onnx" || true

echo "Models directory:"
ls -lh "$DIR"
