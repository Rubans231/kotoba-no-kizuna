#!/usr/bin/env bash
# Installs the companions' voices: the speech.cpp program and the Qwen3-TTS
# model, about 1.9 GB. One time; the app itself never downloads anything. Safe
# to run again: files that are already there and intact are skipped. Nothing is
# started, and nothing outside the app's data dir is changed.
#
# Usage: ./scripts/install-voice.sh [--cpu]
#   --cpu   Linux: the build without Vulkan, for computers without a graphics card
#
# Program: nyosegawa/speech.cpp 0.18.0, MIT.
# Model:   Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice, Apache-2.0, as GGUF by sakasegawa.

set -euo pipefail

IDENTIFIER="com.rubans231.kotobanokizuna"
VERSION="0.18.0"
PROGRAM_URL="https://github.com/nyosegawa/speech.cpp/releases/download/v$VERSION"
MODEL="Qwen3-TTS-12Hz-1.7B-CustomVoice-Q6_K.gguf"
MODEL_SHA="c4f49f4a1d2e15f5649a1e2f6af95e359f97088313a0c832a9d894f9aac44c51"
MODEL_URL="https://huggingface.co/sakasegawa/Qwen3-TTS-12Hz-1.7B-CustomVoice-GGUF/resolve/a72e6c6575d67652488cdffc1c863215a9899978"
NEEDED_MB=2100

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)
    DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/$IDENTIFIER"
    if [ "${1:-}" = "--cpu" ]; then
      ARCHIVE="speech-$VERSION-linux-x64-cpu.zip"
      ARCHIVE_SHA="f1fa804d21357f9674d8ccf353c189d6dfabbb5770d8b66362f438589c1291b5"
    else
      ARCHIVE="speech-$VERSION-linux-x64-vulkan.zip"
      ARCHIVE_SHA="333c4f3d359f721f178866c9029cba25bb495de56631ccc04deccefedeeb8d49"
    fi
    ;;
  Darwin-arm64)
    DATA_DIR="$HOME/Library/Application Support/$IDENTIFIER"
    ARCHIVE="speech-$VERSION-macos-arm64-metal.zip"
    ARCHIVE_SHA="517cb5d74f51eeb4803ec7db1395f484fe6edd2a47303f69969b8041cfee041e"
    ;;
  MINGW*-x86_64 | MSYS*-x86_64)
    DATA_DIR="$APPDATA/$IDENTIFIER"
    ARCHIVE="speech-$VERSION-windows-x64-vulkan.zip"
    ARCHIVE_SHA="b77068a7a03bad90e9d3f1727f064f3bdd1a379d28ad59f43ac4669f256f6d6c"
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
if [ ! -f "$DIR/$MODEL" ]; then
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
echo "The voices are ready in $DIR. Restart the app, then see Settings > Voices."
