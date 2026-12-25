#!/usr/bin/env bash
# Builds the AppImage on this computer (docs/building.md).
#
#   scripts/bundle-linux.sh              the complete edition
#   scripts/bundle-linux.sh --install    and installs it as ~/Applications/kotoba-no-kizuna.AppImage,
#                                        after backing up your progress
#   scripts/bundle-linux.sh --lean       without the engines inside
#
# linuxdeploy, which packs the AppImage, looks at every file in every folder
# of PATH and crashes on one it may not look at (a link into another user's
# private folder: "boost::filesystem::status: Permission denied"). For this
# build only, such a folder is stood in for by one of links to the rest of
# it. Nothing on the system is changed.
set -euo pipefail

cd "$(dirname "$0")/.."

install=false
lean=false
for option in "$@"; do
  case "$option" in
    --install) install=true ;;
    --lean) lean=true ;;
    -h | --help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "Unknown option: $option (see --help)" >&2; exit 2 ;;
  esac
done

app_id=com.rubans231.kotobanokizuna
if $install && pgrep -x kotoba-no-kizun >/dev/null 2>&1; then
  echo "Close the app first: its progress is backed up before installing." >&2
  exit 1
fi

# Whether linuxdeploy would crash on this: it exists, but looking at it is not allowed.
forbidden() {
  [[ -L "$1" && ! -e "$1" ]] || return 1
  local why
  why=$(LC_ALL=C stat -L -- "$1" 2>&1 >/dev/null) || true
  [[ "$why" == *"Permission denied"* ]]
}

shadows="${XDG_CACHE_HOME:-$HOME/.cache}/kotoba-build-path"
rm -rf "$shadows"

declare -A use=()
clean=()
IFS=: read -r -a folders <<<"$PATH"
for folder in "${folders[@]}"; do
  [[ -n "$folder" && -d "$folder" ]] || continue
  real=$(readlink -f -- "$folder") || continue
  # The same folder under another name (/bin, /usr/sbin on Arch) counts once.
  [[ -z "${use[$real]:-}" ]] || continue
  use[$real]=$folder
  for file in "$folder"/*; do
    if forbidden "$file"; then
      echo "linuxdeploy can't look at $file: leaving it out of this build's PATH."
      use[$real]="$shadows/${#clean[@]}"
      mkdir -p "${use[$real]}"
      for other in "$folder"/*; do
        forbidden "$other" || ln -s "$other" "${use[$real]}/"
      done
      break
    fi
  done
  clean+=("${use[$real]}")
done
PATH=$(IFS=:; echo "${clean[*]}")
export PATH

build=(pnpm tauri build --bundles appimage)
if ! $lean; then
  if [[ ! -x src-tauri/engines/llama/llama-server ]]; then
    python3 -I scripts/fetch-engines.py
  fi
  build+=(--config src-tauri/tauri.complete.conf.json)
fi

bundles=src-tauri/target/release/bundle/appimage
# The Arch-based systems' libraries are too new for linuxdeploy's own strip.
NO_STRIP=true "${build[@]}"

appimage=$(ls -t "$bundles"/*.AppImage | head -n 1)
echo "Built: $appimage"

if $install; then
  database="${XDG_CONFIG_HOME:-$HOME/.config}/$app_id/kotoba.db"
  if [[ -f "$database" ]]; then
    backup="$HOME/kotoba-backup-$(date +%Y-%m-%d-%H%M%S)"
    mkdir -p "$backup"
    cp -p "$database"* "$backup/"
    echo "Backed up your progress to $backup"
  fi
  target="$HOME/Applications/kotoba-no-kizuna.AppImage"
  install -D -m 755 "$appimage" "$target"
  echo "Installed: $target"
  echo "Start it with: WEBKIT_DISABLE_DMABUF_RENDERER=1 $target"
fi
