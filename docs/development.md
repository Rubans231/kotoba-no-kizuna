# Development

Build and run the app from source.

## 1. Install prerequisites

All systems: [Node.js](https://nodejs.org) 22.12 or newer,
[Rust](https://rustup.rs) 1.92 or newer, and Git.

**Windows**: install [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
with the "Desktop development with C++" workload. WebView2 is already part of
Windows 10 and 11.

**macOS**

```bash
xcode-select --install
```

**Ubuntu / Debian**

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev libasound2-dev
```

**Fedora**

```bash
sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file \
  libappindicator-gtk3-devel librsvg2-devel libxdo-devel alsa-lib-devel
sudo dnf group install "c-development"
```

**Arch**

```bash
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl \
  appmenu-gtk-module libappindicator-gtk3 librsvg xdotool alsa-lib
```

## 2. Run

```bash
git clone https://github.com/Rubans231/kotoba-no-kizuna.git
cd kotoba-no-kizuna
npm install
npm run tauri dev
```

**Arch Linux**: start it with these variables. They select X11 and turn off a WebKitGTK
renderer that can leave the window blank, most often on Wayland or with NVIDIA drivers:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 npm run tauri dev
```

Start a model server first: [Install → Set up a model server](install.md#2-set-up-a-model-server).

For settings, copy `src-tauri/.env.example` to `src-tauri/.env`. See
[Configuration](configuration.md).

## Commands

| Command | Does |
|---|---|
| `npm run tauri dev` | Run the full app |
| `npm run dev` | Run the frontend in a browser; backend calls fail |
| `npm run lint` | Lint with oxlint |
| `npm test` | Run the frontend tests |
| `npm run build` | Typecheck and build the frontend |
| `npm run tauri build` | Build installers for the current system |
| `./scripts/reset-dev-db.sh` | Start with an empty database; the old one is kept as a backup |
| `./scripts/download-sam2.sh` | Download the SAM2 model |

Development and installed builds, and all branches, share the same database and data
folder. A branch with fewer migrations can't open a database used by a newer one; see
[Troubleshooting](troubleshooting.md#database).

## Tests

```bash
npm test                    # scheduling, search, streak
cd src-tauri && cargo test  # backend
```

Four more tests need external resources and are skipped by default:

```bash
# Both output formats against the running model server
cargo test live_server -- --ignored --nocapture

# Web search, a page, and a YouTube transcript
cargo test live_web -- --ignored --nocapture

# Play silence on the sound device
cargo test live_sound -- --ignored

# Start, swap and stop the real llama-server and ComfyUI
cargo test live_engines -- --ignored --nocapture

# Render through the running ComfyUI and cut the result out
SAM2_MODEL_DIR=~/.local/share/com.rubans231.kotobanokizuna/models/sam2 \
LIVE_OUT=/path/to/output cargo test live_comfyui -- --ignored --nocapture

# SAM2 cutout over a folder of images; the output folder must exist
SAM2_MODEL_DIR=~/.local/share/com.rubans231.kotobanokizuna/models/sam2 \
SAM2_TEST_IN=/path/to/images SAM2_TEST_OUT=/path/to/output \
cargo test --release real_images -- --ignored --nocapture
```

## Add a database migration

1. Create `src-tauri/migrations/0NN_name.sql`.
2. Register it in the `migrations` list in `src-tauri/src/main.rs`.

Never edit a migration that has shipped; add a new one.

## Commits

One logical change per commit. Prefix the subject with the area it touches:
`art:`, `ci:`, `comfyui:`, `docs:`, `llm:`, `lora:`, `packaging:`, `scripts:`, `study:`, `ui:`.

## See also

- [Architecture](architecture.md)
- [Releasing](releasing.md)
