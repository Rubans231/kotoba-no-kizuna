#!/usr/bin/env bash
# Downloads the SAM 2.1 (large) weights used to cut characters out of their
# background for the chat sprite. ~470 MB, one time; the app itself never
# downloads anything. Safe to re-run: files that are already there and
# intact are skipped.
#
# Installs to the app's data dir, or to SAM2_MODEL_DIR if you set it here
# (then set the same value in src-tauri/.env so the app looks there too).
#
# Model: facebook/sam2.1-hiera-large, Apache-2.0, ONNX export by onnx-community.

set -euo pipefail

IDENTIFIER="com.rubans231.kotobanokizuna"
REVISION="f77aa0cb60f91ab60413af243026a393424ab069"
BASE_URL="https://huggingface.co/onnx-community/sam2.1-hiera-large-ONNX/resolve/$REVISION/onnx"

case "$(uname -s)" in
  Linux*) DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/$IDENTIFIER" ;;
  Darwin*) DATA_DIR="$HOME/Library/Application Support/$IDENTIFIER" ;;
  *) DATA_DIR="${APPDATA:?Set SAM2_MODEL_DIR}/$IDENTIFIER" ;;
esac
MODEL_DIR="${SAM2_MODEL_DIR:-$DATA_DIR/models/sam2}"

if command -v sha256sum >/dev/null; then
  sha256() { sha256sum "$1" | cut -d' ' -f1; }
else
  sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
fi

fetch() {
  local name="$1" expected="$2" dest="$MODEL_DIR/$1"
  if [ -f "$dest" ] && [ "$(sha256 "$dest")" = "$expected" ]; then
    echo "ok       $name"
    return
  fi
  echo "fetching $name"
  curl -fL --retry 3 --progress-bar -o "$dest.part" "$BASE_URL/$name"
  if [ "$(sha256 "$dest.part")" != "$expected" ]; then
    rm -f "$dest.part"
    echo "Checksum mismatch for $name - try again." >&2
    exit 1
  fi
  mv "$dest.part" "$dest"
}

mkdir -p "$MODEL_DIR"
fetch vision_encoder_fp16.onnx fd03090acb1ffff8e2dd8925602a67cb6523904417fceddb9811c67b487d2c37
fetch vision_encoder_fp16.onnx_data 582e72fd400e4012cedeb9109b0e7cbe61100bd7b1fe2dcf35a42ff6381fd472
fetch prompt_encoder_mask_decoder.onnx a21b3b09f6e5f5838d630d92a150914ca58f8f58b603b8f53fc32b03da982203
fetch prompt_encoder_mask_decoder.onnx_data bfdcd4f7ee04298a82fe1aaf1bd7b8edf544d36901e1a886f01892fb915bd63c
echo "SAM2 is ready in $MODEL_DIR"
