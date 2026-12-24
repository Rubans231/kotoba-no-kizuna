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

**Don't publish these.** CachyOS has a very new glibc, and a Linux build only runs on
systems with the same glibc or newer, so an AppImage from your machine won't start on
Ubuntu 24.04. The GitHub build uses Ubuntu 24.04, which is what the download table
promises.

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
