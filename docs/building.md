# Building and publishing, step by step (from CachyOS / Arch)

This is the hands-on version of [Releasing](releasing.md): from a fresh CachyOS install to
installers for Windows, macOS and Linux on your GitHub Releases page.

The short version: **you build Linux yourself if you want to try it, and GitHub builds all
three systems for you** when you push a version tag. Windows and macOS installers can't be
made on Linux (macOS needs Apple's tools; Windows cross-building isn't supported for the
`.msi`), which is why `.github/workflows/release.yml` builds each system on its own machine.

## 1. One-time setup

Everything Tauri, the Rust backend and the frontend need:

```bash
sudo pacman -S --needed base-devel git curl wget file openssl \
  webkit2gtk-4.1 libappindicator-gtk3 librsvg xdotool alsa-lib \
  rustup nodejs npm python github-cli fuse2
rustup default stable
# pnpm, the version in package.json's packageManager:
sudo npm install -g pnpm@12.17.0
pnpm --version        # 12.17.0
```

Log in to GitHub once (opens a browser):

```bash
gh auth login         # GitHub.com, HTTPS, log in with a web browser
```

## 2. Get the code and the patches

```bash
git clone https://github.com/Rubans231/kotoba-no-kizuna.git
cd kotoba-no-kizuna
git switch -c summon-3d                      # a branch for the new work
git am --3way /path/to/patches/*.patch       # see patches/README.md
pnpm install
```

Check that everything still passes before building:

```bash
pnpm lint && pnpm test && pnpm build
(cd src-tauri && cargo test)
```

If `cargo` says **"failed to calculate checksum of ... vendor/sqlx/tests/sqlite/sqlite.db"**,
that file was dropped because `.gitignore` used to ignore every `*.db`. Put it back from the
crate and commit it:

```bash
cd src-tauri
v=$(grep -A1 '^name = "sqlx"$' Cargo.lock | sed -n 's/^version = "\(.*\)"/\1/p')
curl -fsSL "https://crates.io/api/v1/crates/sqlx/$v/download" | tar -xz -C /tmp
cp "/tmp/sqlx-$v/tests/sqlite/sqlite.db" vendor/sqlx/tests/sqlite/
git add vendor/sqlx/tests/sqlite/sqlite.db && git commit -m "packaging: restore a vendored file cargo checks"
cd ..
```

(CI has the same problem if the file isn't in the repository; `.gitignore` now makes an
exception for the vendored crates so it gets committed.)

## 3. Run it

```bash
llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 -c 16384 -np 1 --port 8080   # terminal 1
pnpm tauri dev                                                             # terminal 2
```

**NVIDIA + WebKitGTK:** if the window is blank or white, or the 3D scenes fall back to 2D,
start it with the DMA-BUF renderer off (a known WebKitGTK issue with the proprietary
driver):

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 pnpm tauri dev
```

Put the same variable in your desktop launcher for the installed app if you need it.

To look at the summon scenes without spending anything: `pnpm dev`, then open
http://localhost:5173/animation-lab.html ([Development](development.md#animation-lab)).

## 4. Build the Linux installers on your machine

```bash
NO_STRIP=true pnpm tauri build                                           # lean edition
python3 -I scripts/fetch-engines.py                                      # complete edition: fetch the engines once
NO_STRIP=true pnpm tauri build --config src-tauri/tauri.complete.conf.json
```

- `NO_STRIP=true` is needed on Arch-based systems: the AppImage tool's own `strip` is too old
  for Arch's libraries and fails otherwise.
- The files are in `src-tauri/target/release/bundle/`: `deb/`, `rpm/`, `appimage/`.
- Install and try yours: `./src-tauri/target/release/bundle/appimage/*.AppImage`.
- Or all of it in one command, which also works around linuxdeploy's crash
  `boost::filesystem::status: Permission denied: "/usr/bin/..."` (a file in a folder of
  PATH that you may not look at):

  ```bash
  scripts/bundle-linux.sh --install   # builds the AppImage, backs up your progress, installs it
  scripts/bundle-linux.sh --run       # the same, and starts it; if the build fails, nothing starts
  ```

**Don't publish these.** CachyOS has a very new glibc, and a Linux build only runs on
systems with the same glibc or newer, so an AppImage from your machine won't start on
Ubuntu 24.04. The GitHub build uses Ubuntu 24.04, which is what the download table
promises.

### Your own complete build, with the models you already have

The complete edition carries llama-server, the voice engine and uv inside, and starts and
stops them (and ComfyUI) itself. These steps build it, install it, and put the models you
already have where it looks, so nothing is downloaded twice.

Two things to know first:

- **`pnpm tauri dev` and the installed app share everything**: the database
  (`~/.config/com.rubans231.kotobanokizuna/kotoba.db`) and the data folder
  (`~/.local/share/com.rubans231.kotobanokizuna`, called `$D` below). Models you set up for
  one are there for the other. Never run both at once.
- **The installed app doesn't read `src-tauri/.env`**, only
  `~/.config/com.rubans231.kotobanokizuna/.env`.

**1. Back up your progress**, with the app closed:

```bash
mkdir -p ~/kotoba-backup-$(date +%F)
# With kotoba.db-wal: after a crash, the newest progress is still in that one.
cp ~/.config/com.rubans231.kotobanokizuna/kotoba.db* ~/kotoba-backup-$(date +%F)/
```

**2. Check and build** (from the repository, on the branch you want to build):

```bash
pnpm install
pnpm lint && pnpm test && pnpm build
(cd src-tauri && cargo test)
python3 -I scripts/fetch-engines.py            # llama.cpp, speech.cpp, uv: once, pinned and checked
NO_STRIP=true pnpm tauri build --config src-tauri/tauri.complete.conf.json
```

**3. Install it** (on Arch/CachyOS, use the AppImage):

```bash
mkdir -p ~/Applications
cp src-tauri/target/release/bundle/appimage/*.AppImage ~/Applications/kotoba-no-kizuna.AppImage
chmod +x ~/Applications/kotoba-no-kizuna.AppImage
```

With an NVIDIA card, start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1 ~/Applications/kotoba-no-kizuna.AppImage`
(see [Run it](#3-run-it)). Don't start it yet.

**4. Find your models:**

```bash
D=~/.local/share/com.rubans231.kotobanokizuna
find ~ \( -name '*.gguf' -o -name '*.safetensors' \) -size +50M -not -path '*/node_modules/*' 2>/dev/null
ls "$D/models" 2>/dev/null
```

Models fetched with `llama-server -hf` are in `~/.cache/llama.cpp/`.

**5. Put them where the app looks.** `cp -al` makes hard links: the file is in both places
at once, takes no extra space and is instant, so the old place keeps working. Use `mv`
instead to take it out of the old place. Both only work within one disk; across disks, use
`cp`.

| What | Where (in `$D`) | Name |
|---|---|---|
| Language model | `models/llm/` | anything; its `mmproj*.gguf` goes in the same folder |
| Voice (TTS) | `models/voice/` | must contain `TTS` |
| Speech recognition | `models/hearing/` | must contain `ASR`, `transcribe`, `parakeet`, `reazonspeech` or `whisper` |
| SAM2 (sprite cutout) | `models/sam2/` | the files of `scripts/download-sam2.sh` |

```bash
mkdir -p "$D/models/llm" "$D/models/voice" "$D/models/hearing" "$D/models/sam2"
cp -al /path/to/gemma-4-E4B-it-Q4_0.gguf /path/to/mmproj-gemma-4-E4B-it-f16.gguf "$D/models/llm/"
```

Skip what `ls "$D/models"` already showed.

**6. ComfyUI: choose one.**

*A. Let the app install its own* (like any user of the complete edition; recommended).
It goes into `$D/engines/ComfyUI` with its own Python, at the versions in
`src-tauri/comfyui/tested-versions.json`. It takes each model it needs from
`~/comfy/ComfyUI/models` if it is there at the right size, as a hard link (no extra space,
and `~/comfy/ComfyUI` keeps working), along with the companions' trained LoRAs. So it only
downloads ComfyUI and PyTorch, a few GB, instead of about 15 GB.

You start it in step 8: **Settings > Models > Character art > Install character art** (20
to 60 minutes; the log shows in the card). LoRA training keeps using `~/comfy/.venv` and
`~/comfy/sd-scripts`, and reads the base models from the app's ComfyUI.

*B. Keep using `~/comfy/ComfyUI`.* The app uses it when it hasn't installed its own. It
has to be told which Python runs it: the app looks for a `.venv` next to that folder
first, and `~/comfy/.venv` is the training environment, which can't run ComfyUI. With
comfy-cli, ComfyUI runs on the Python comfy-cli is installed in:

```bash
PY=$(head -1 "$(command -v comfy)" | sed 's/^#!//')
"$PY" -c 'import torch, comfy_cli; print(torch.__version__)'   # must work, and not be ~/comfy/.venv
mkdir -p ~/.config/com.rubans231.kotobanokizuna
echo "COMFYUI_PYTHON=$PY" >> ~/.config/com.rubans231.kotobanokizuna/.env
```

**7. Settings file.** `~/.config/com.rubans231.kotobanokizuna/.env` needs nothing else. If
you copied lines from `src-tauri/.env`, remove `COMFYUI_OUTPUT_DIR` and
`COMFYUI_LORAS_DIR` for choice A: they would point to `~/comfy`.

**8. First start.** Start the AppImage (step 3).

- In the setup dialog, choose **Skip, I have my own**.
- **Settings > Models**: press **Look again**, then choose the language, voice and speech
  recognition models.
- **Settings > Engines**: leave on, so the app starts and stops them.
- Choice A only: **Settings > Models > Character art > Install character art**.

**9. Check each part.**

- **Chat**: write to a companion. The first reply waits for the model to load.
- **Voice**: press Listen on a reply.
- **Character art**: generate something in the Studio.

If something doesn't start, its log is in `$D/logs/` (`llama-server.log`, `comfyui.log`,
`voice.log`, `hearing.log`). For ComfyUI, also run `python setup_comfyui.py --check` from
`src-tauri/comfyui/` while it runs.

## 5. Publish a release (all three systems, built by GitHub)

For each release:

```bash
# 1. Pick the version (YEAR.RELEASE.FIX) and write it everywhere.
python3 -I scripts/set-version.py 2026.2.0
pnpm install --lockfile-only
(cd src-tauri && cargo check)
git commit -am "packaging: version 2026.2.0"

# 2. Get it onto main.
git push -u origin summon-3d
gh pr create --base main --fill
gh pr merge --merge
gh pr view --json state                  # must say MERGED

# 3. Tag main and push the tag: this starts the build.
git switch main
git pull --ff-only origin main
git tag v2026.2.0
git push origin v2026.2.0

# 4. Watch it (15-30 minutes the first time; 6 builds: 3 systems x lean/complete).
gh run watch

# 5. Try an installer from the draft, then publish it.
gh release view v2026.2.0 --web
gh release edit v2026.2.0 --draft=false
```

What ends up on the release page:

| System | Files |
|---|---|
| Windows 10/11 | `.exe` (installer) and `.msi` |
| macOS 14+, Apple Silicon | `.dmg` |
| Linux | `.deb`, `.rpm`, `.AppImage` |

Each in a `-lean` and a `-complete` edition, with a `SHA256SUMS-<system>-<edition>.txt`.

### Try the build without releasing

```bash
gh workflow run release.yml          # builds everything, no tag, no release
gh run watch
gh run download                      # the installers, into the current folder
```

### If something goes wrong

- **"Resource not accessible by integration" (403) when attaching files**: on GitHub,
  **Settings → Actions → General → Workflow permissions → Read and write permissions**.
- **The tag check fails** ("Tag is v... but tauri.conf.json says ..."): the version wasn't
  set everywhere. Run `scripts/set-version.py` again, commit, and move the tag (below).
- **A build fails**: open it with `gh run view --log-failed`. Fix it on `main`, then move
  the tag to the fix (only before you publish):

  ```bash
  gh release delete v2026.2.0 --yes
  git push origin :refs/tags/v2026.2.0
  git tag -f v2026.2.0 && git push origin v2026.2.0
  ```

- **Windows says the app is from an unknown publisher / macOS says it's damaged**: the
  installers aren't signed. Windows: "More info → Run anyway". macOS: right-click → Open,
  or `xattr -dr com.apple.quarantine "/Applications/Kotoba no Kizuna.app"`. Signing needs a
  paid certificate (Windows) or an Apple Developer account (macOS); Tauri's docs on code
  signing explain how to add them to the workflow as secrets.
