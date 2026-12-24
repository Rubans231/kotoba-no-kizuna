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
pnpm install
pnpm tauri dev
```

**Arch Linux**: start it with these variables. They select X11 and turn off a WebKitGTK
renderer that can leave the window blank, most often on Wayland or with NVIDIA drivers:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 pnpm tauri dev
```

Then either start a model server yourself ([Install → Set up a model server](install.md#3-set-up-a-model-server)),
or fetch the programs the complete edition ships, and let the setup dialog download models:

```bash
python3 -I scripts/fetch-engines.py   # llama.cpp, speech.cpp and uv, into src-tauri/engines/
```

`pnpm tauri dev` uses them from there. Models you put in `models/` in the repository show
up in **Settings > Models**.

For settings, copy `src-tauri/.env.example` to `src-tauri/.env`. See
[Configuration](configuration.md).

## Commands

| Command | Does |
|---|---|
| `pnpm tauri dev` | Run the full app |
| `pnpm dev` | Run the frontend in a browser; backend calls fail |
| `pnpm dev`, then `/animation-lab.html` | Play the summon and farewell scenes; see [Animation lab](#animation-lab) |
| `pnpm lint` | Lint with oxlint |
| `pnpm test` | Run the frontend tests |
| `pnpm build` | Typecheck and build the frontend |
| `pnpm tauri build` | Build installers for the current system |
| `./scripts/reset-dev-db.sh` | Start with an empty database; the old one is kept as a backup |
| `./scripts/download-sam2.sh` | Download the SAM2 model |
| `python3 -I scripts/fetch-engines.py` | Fetch the complete edition's programs for this system |

Development and installed builds, and all branches, share the same database and data
folder. A branch with fewer migrations can't open a database used by a newer one; see
[Troubleshooting](troubleshooting.md#database).

## Tests

```bash
pnpm test                    # scheduling, search, streak
cd src-tauri && cargo test  # backend
```

More tests need external resources and are skipped by default:

```bash
# Both output formats against the running model server
cargo test live_server -- --ignored --nocapture

# Web search, a page, and a YouTube transcript
cargo test live_web -- --ignored --nocapture

# Play silence on the sound device
cargo test live_sound -- --ignored

# Speak two sentences and recognize them again (voice server on 8190, recognition on 8196)
cargo test live_hearing -- --ignored --nocapture

# Download a small file from Hugging Face and check its hash
cargo test live_download -- --ignored

# What the hardware scan sees on this computer
cargo test live_scan -- --ignored --nocapture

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

## Animation lab

With `pnpm dev` running, http://localhost:5173/animation-lab.html plays every summon and
farewell scene in the browser, without the backend, a profile or spending anything
(`src/dev/`; not part of `pnpm build`). The select sets Summon effects.

- `?play=<case>` starts one (`reveal3`, `reveal4`, `reveal5`, `item`, `lights`, `bar`, `sell`,
  `gacha` for the whole Summon page, and `board`, `lightsScene`, `barScene`, `sellScene`
  for scripted ones), `?q=high|low|off` sets the tier, `?hold=1` keeps it up at the end
- The scripted ones are driven from the console: `boardLab.roll(4)`, `boardLab.step()`,
  `boardLab.landAs(5)`, `boardLab.modify()`; `sceneLab.set({ step: 3 })`
- `window.__scene3dTime = 2.5` holds every scene at that second (for screenshots; `delete` it
  to let time run), and `window.__scene3dStages` lists the live renderers: each one's
  `info.memory` should be gone once its scene closes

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
