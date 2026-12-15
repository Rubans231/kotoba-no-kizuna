#!/usr/bin/env bash
# Installs the companions' voices and speech recognition: the speech.cpp
# program, the Qwen3-TTS model and the Qwen3-ASR model, about 2.8 GB. One time; the app itself never downloads anything. Safe
# to run again: files that are already there and intact are skipped. Nothing is
# started, and nothing outside the app's data dir is changed.
#
# Usage: ./scripts/install-voice.sh [--cpu]
#   --cpu   Linux: the build without Vulkan, for computers without a graphics card
#
# Program: nyosegawa/speech.cpp 0.18.1, MIT.
# Models:  Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice and Qwen/Qwen3-ASR-0.6B,
#          Apache-2.0, as GGUF by sakasegawa.

set -euo pipefail

IDENTIFIER="com.rubans231.kotobanokizuna"
VERSION="0.18.1"
PROGRAM_URL="https://github.com/nyosegawa/speech.cpp/releases/download/v$VERSION"
MODEL="Qwen3-TTS-12Hz-1.7B-CustomVoice-Q6_K.gguf"
MODEL_SHA="c4f49f4a1d2e15f5649a1e2f6af95e359f97088313a0c832a9d894f9aac44c51"
MODEL_URL="https://huggingface.co/sakasegawa/Qwen3-TTS-12Hz-1.7B-CustomVoice-GGUF/resolve/a72e6c6575d67652488cdffc1c863215a9899978"
ASR_MODEL="Qwen3-ASR-0.6B-Q8_0.gguf"
ASR_MODEL_SHA="416e10c15b4a3d9002bd337d18fc450233fdf68502b6e10d1379d2789838afd0"
ASR_MODEL_URL="https://huggingface.co/sakasegawa/Qwen3-ASR-0.6B-GGUF/resolve/e6744a19008a6296a361d58868077101e85d210b"
NEEDED_MB=3000

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/$IDENTIFIER"
    if [ "${1:-}" = "--cpu" ]; then
      ARCHIVE="speech-$VERSION-linux-x64-cpu.zip"
      ARCHIVE_SHA="47bf6dcc0fce2e5f8943b97f279d3f672eec37d04445ba0a7440b48826f9f9f4"
    else
      ARCHIVE="speech-$VERSION-linux-x64-vulkan.zip"
      ARCHIVE_SHA="2116abbd2a85f762a8003906d60fe28d4f1acaa27dec7d563399063e7bf6c5f8"
    fi
    ;;
  Darwin-arm64)
    DATA_DIR="$HOME/Library/Application Support/$IDENTIFIER"
    ARCHIVE="speech-$VERSION-macos-arm64-metal.zip"
    ARCHIVE_SHA="e423969b88718ee1b9cf63ed29e7fea4f69eb45fbf93d53aca0fd60eba660f96"
    ;;
  MINGW*-x86_64 | MSYS*-x86_64)
    DATA_DIR="$APPDATA/$IDENTIFIER"
    ARCHIVE="speech-$VERSION-windows-x64-vulkan.zip"
    ARCHIVE_SHA="aa4221da68a04693195ee534a5370d54c0a5564728d98b71d80e46a391bf3695"
    ;;
  *)
    echo "There is no build of speech.cpp for $(uname -s) on $(uname -m)." >&2
    exit 1
    ;;
esac
DIR="$DATA_DIR/engines/speech"

if command -v sha256sum >/dev/null; then
  sha256() { sha256sum "$1" | cut -d' ' -f1; }
else
  sha256() { shasum -a 256 "$1" | cut -d' ' -f1; }
fi

fetch() {
  local url="$1" expected="$2" dest="$3"
  if [ -f "$dest" ] && [ "$(sha256 "$dest")" = "$expected" ]; then
    echo "ok       $(basename "$dest")"
    return
  fi
  echo "fetching $(basename "$dest")"
  # Continues where an interrupted download stopped.
  curl -fL --retry 3 --progress-bar -C - -o "$dest.part" "$url"
  if [ "$(sha256 "$dest.part")" != "$expected" ]; then
    rm -f "$dest.part"
    echo "Checksum mismatch for $(basename "$dest") - try again." >&2
    exit 1
  fi
  mv "$dest.part" "$dest"
}

mkdir -p "$DIR"
if [ ! -f "$DIR/$MODEL" ] || [ ! -f "$DIR/$ASR_MODEL" ]; then
  FREE_MB=$(df -Pm "$DIR" | awk 'NR==2 {print $4}')
  if [ "$FREE_MB" -lt "$NEEDED_MB" ]; then
    echo "Not enough space: $NEEDED_MB MB needed, $FREE_MB MB free." >&2
    exit 1
  fi
fi

fetch "$PROGRAM_URL/$ARCHIVE" "$ARCHIVE_SHA" "$DIR/$ARCHIVE"
# bsdtar, which Windows and macOS come with, also reads zip files.
if command -v unzip >/dev/null; then
  unzip -qo "$DIR/$ARCHIVE" -d "$DIR"
else
  tar -xf "$DIR/$ARCHIVE" -C "$DIR"
fi
if [ -f "$DIR/speech" ]; then chmod +x "$DIR/speech"; fi
fetch "$MODEL_URL/$MODEL" "$MODEL_SHA" "$DIR/$MODEL"
fetch "$ASR_MODEL_URL/$ASR_MODEL" "$ASR_MODEL_SHA" "$DIR/$ASR_MODEL"
echo "The voices and speech recognition are ready in $DIR. Restart the app, then see Settings > Voices."
