#!/usr/bin/env bash
# Download the speech and OCR models that ship inside the installer.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/src-tauri/models"
mkdir -p "$DIR"

fetch() {
  local url="$1" dest="$2"
  if [[ -f "$dest" && -s "$dest" ]]; then
    echo "have $(basename "$dest")"
    return
  fi
  echo "get $(basename "$dest")"
  curl -fL --retry 4 --retry-delay 2 "$url" -o "$dest"
}

HF="https://huggingface.co"
RAPID="$HF/DjB314/RapidOCR/resolve/main/v3.9.2"

fetch "$HF/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin" "$DIR/ggml-base-q5_1.bin"
fetch "$HF/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin" "$DIR/ggml-small-q5_1.bin"
fetch "$HF/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin" "$DIR/ggml-silero-v5.1.2.bin"

# PP-OCR mobile ONNX exports used by oar-ocr. Filenames match the worker loader.
fetch "$RAPID/onnx/PP-OCRv4/det/ch_PP-OCRv4_det_mobile.onnx" "$DIR/ch_PP-OCRv4_det_infer.onnx"
fetch "$RAPID/onnx/PP-OCRv4/rec/ch_PP-OCRv4_rec_mobile.onnx" "$DIR/ch_PP-OCRv4_rec_infer.onnx"
fetch "$RAPID/onnx/PP-OCRv4/rec/latin_PP-OCRv3_rec_mobile.onnx" "$DIR/latin_PP-OCRv3_rec_mobile.onnx"
fetch "$RAPID/onnx/PP-OCRv4/rec/devanagari_PP-OCRv4_rec_mobile.onnx" "$DIR/devanagari_PP-OCRv4_rec_infer.onnx"
fetch "$RAPID/onnx/PP-OCRv4/rec/ta_PP-OCRv4_rec_mobile.onnx" "$DIR/ta_PP-OCRv4_rec_mobile.onnx"

fetch "$RAPID/paddle/PP-OCRv4/rec/latin_PP-OCRv3_rec_mobile/latin_dict.txt" "$DIR/latin_dict.txt"
fetch "$RAPID/paddle/PP-OCRv4/rec/en_PP-OCRv4_rec_mobile/en_dict.txt" "$DIR/en_dict.txt"
fetch "$RAPID/paddle/PP-OCRv4/rec/ch_PP-OCRv4_rec_mobile/ppocr_keys_v1.txt" "$DIR/ppocr_keys_v1.txt"
fetch "$RAPID/paddle/PP-OCRv4/rec/devanagari_PP-OCRv4_rec_mobile/devanagari_dict.txt" "$DIR/devanagari_dict.txt"
fetch "$RAPID/paddle/PP-OCRv4/rec/ta_PP-OCRv4_rec_mobile/ta_dict.txt" "$DIR/ta_dict.txt"

need=(
  ggml-base-q5_1.bin
  ggml-small-q5_1.bin
  ggml-silero-v5.1.2.bin
  ch_PP-OCRv4_det_infer.onnx
  latin_PP-OCRv3_rec_mobile.onnx
  latin_dict.txt
  devanagari_PP-OCRv4_rec_infer.onnx
  devanagari_dict.txt
  ta_PP-OCRv4_rec_mobile.onnx
  ta_dict.txt
)
for name in "${need[@]}"; do
  if [[ ! -s "$DIR/$name" ]]; then
    echo "Missing required model: $name" >&2
    exit 1
  fi
done

echo "Models directory:"
ls -lh "$DIR"
