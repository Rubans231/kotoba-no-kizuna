# Install

Everything runs on your machine. Each release comes in two editions:

| Edition | What's inside | Then |
|---|---|---|
| **complete** | The app, llama.cpp, speech.cpp and uv | On first start it looks at your computer and downloads models that suit it |
| **lean** | The app alone | You run a model server yourself, or point it to your own programs |

1. [Install the app](#1-install-the-app)
2. [First start](#2-first-start): choose a preset (complete edition)
3. [Set up a model server](#3-set-up-a-model-server) (lean edition): llama-server or Ollama
4. [Optional: character art](#4-optional-character-art)

To run from source instead, see [Development](development.md).

## Requirements

| | Minimum |
|---|---|
| Windows | 10 or 11, x64 |
| macOS | 14, Apple Silicon |
| Linux | x64, glibc 2.38, WebKitGTK 4.1 (Ubuntu 24.04, Debian 13, Fedora 39 or newer) |
| Memory for the models | 8 GB of RAM for the Low preset, on the processor. A graphics card with 6 GB or more for the others |
| Disk | 5 to 20 GB for the models, depending on the preset, and 15 GB more for character art |
| Complete edition on Linux | The Vulkan loader, OpenMP and OpenSSL 3 (`libvulkan1`, `libgomp1`, `libssl3`); the `.deb` and `.rpm` install them |

## 1. Install the app

Download the file for your system and edition from
[Releases](https://github.com/Rubans231/kotoba-no-kizuna/releases). Each file's name ends
in `-complete` or `-lean`. To check a download, compare its SHA-256 with the
`SHA256SUMS` file of the same system and edition.

**Windows**: run the `.exe` installer. Builds are unsigned, so SmartScreen may
warn: choose **More info → Run anyway**.

**macOS**: open the `.dmg` and drag the app to Applications. Builds are not
notarized, so clear the quarantine flag once:

```bash
xattr -dr com.apple.quarantine "/Applications/kotoba-no-kizuna.app"
```

**Ubuntu / Debian**

```bash
sudo apt install ./kotoba-no-kizuna_*_amd64-complete.deb
```

**Fedora**

```bash
sudo dnf install ./kotoba-no-kizuna-*.x86_64-complete.rpm
```

**Other Linux**

```bash
chmod +x kotoba-no-kizuna_*_amd64-complete.AppImage
./kotoba-no-kizuna_*_amd64-complete.AppImage
```

On Arch, or if the window is blank or crashes on Wayland, start it with:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 ./kotoba-no-kizuna_*_amd64-complete.AppImage
```

## 2. First start

The complete edition opens a setup dialog:

1. **Scan this computer** finds the graphics card, memory and free disk space.
2. Choose a preset, like a game's graphics settings. The one that suits the computer is
   marked:

   | Preset | For | Language model | Download |
   |---|---|---|---|
   | Low | The processor, 8 GB of RAM | Gemma 4 E2B | 4.2 GB |
   | Medium | A graphics card with 6 to 8 GB | Gemma 4 E4B | 7.1 GB |
   | High | 12 GB | Gemma 4 12B, and character art | 10 GB + 15 GB |
   | Ultra | 16 GB or more | Gemma 4 26B-A4B, and character art | 18 GB + 15 GB |

   Each also has a voice model and a speech recognition model that suit it.
3. **Download**. You can use the app meanwhile; each part works once its model is there.

Models come from Hugging Face, pinned to a version and checked against their SHA-256.
Change them any time in **Settings > Models**, which also takes models you already
have: put a `.gguf` file in the `models` folder the dialog shows, or add the folder it is in.

**Skip, I have my own** is for the next section.

## 3. Set up a model server

For the lean edition, or to run the model server yourself. Use **one** of these. llama-server needs no app configuration and is what the app is
developed and tested with.

### Option A: llama-server

Install llama.cpp:

| System | Command |
|---|---|
| Windows | `winget install llama.cpp` |
| macOS | `brew install llama.cpp` |
| Linux | `brew install llama.cpp`, or a [release build](https://github.com/ggml-org/llama.cpp/releases) for your GPU |

Start it. The first run downloads the model (about 5 GB):

```bash
llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 -c 16384 -np 1 --port 8080
```

`-np 1` gives the one conversation the whole context. Without it llama-server splits the
context between several parallel slots (`-c 16384` with 4 slots is 4096 each), and long chats
are refused as "exceeds the available context size". The app then learns the real limit and
sends less, but the companion remembers less of the chat.

To use a GGUF file you already have, replace `-hf ...` with `-m /path/to/model.gguf`.

<details>
<summary>Tested configuration</summary>

All testing was done with Gemma 4 E4B (Q8) on llama-server with these flags:

```bash
llama-server -m Gemma-4-E4B.gguf \
  --jinja -c 16384 -np 1 \
  --temp 1.0 --top-p 0.95 --top-k 64 \
  --host 0.0.0.0 --port 8080
```

`--host 0.0.0.0` lets other devices on your network use the server. Leave it out to
accept connections from this computer only.

The `json_schema` output mode that Ollama needs was tested against this same server,
not against Ollama itself.
</details>

Check that it responds:

```bash
curl http://localhost:8080/v1/models
```

Start the app.

If you have the model as a file, the app can also start and stop llama-server itself: see
[Engines started by the app](configuration.md#engines-started-by-the-app).

### Option B: Ollama

1. Install Ollama.

   | System | Command |
   |---|---|
   | Windows (PowerShell) | `irm https://ollama.com/install.ps1 \| iex` |
   | macOS, Linux | `curl -fsSL https://ollama.com/install.sh \| sh` |

2. Download a model.

   ```bash
   ollama pull gemma4:e4b
   ```

3. Set the context length to 8192 so long conversations fit.

   **Windows** (PowerShell), then quit and reopen Ollama:

   ```powershell
   setx OLLAMA_CONTEXT_LENGTH 8192
   ```

   **macOS**, then quit and reopen Ollama:

   ```bash
   launchctl setenv OLLAMA_CONTEXT_LENGTH 8192
   ```

   **Linux**:

   ```bash
   sudo mkdir -p /etc/systemd/system/ollama.service.d
   printf '[Service]\nEnvironment="OLLAMA_CONTEXT_LENGTH=8192"\n' | sudo tee /etc/systemd/system/ollama.service.d/context.conf
   sudo systemctl daemon-reload
   sudo systemctl restart ollama
   ```

4. Create a file named `.env` in the app's config folder (create the folder if
   the app hasn't run yet).

   | System | Folder |
   |---|---|
   | Windows | `%APPDATA%\com.rubans231.kotobanokizuna` |
   | macOS | `~/Library/Application Support/com.rubans231.kotobanokizuna` |
   | Linux | `~/.config/com.rubans231.kotobanokizuna` |

   ```ini
   LOCAL_LLM_BASE_URL=http://localhost:11434
   LOCAL_LLM_MODEL=gemma4:e4b
   LOCAL_LLM_STRUCTURED_OUTPUT=json_schema
   ```

   All three are required. Ollama ignores the default output format
   (`grammar`), and replies fail to parse without `json_schema`.

   When running from source, you can put these lines in `src-tauri/.env` instead.

5. Check that Ollama responds and lists the model:

   ```bash
   curl http://localhost:11434/v1/models
   ```

6. Restart the app and send a message. The first reply takes longer while the model
   loads.

### Choosing a model

Use an instruction-tuned model that is good at Japanese.

| Model | Ollama | llama-server `-hf` | Download |
|---|---|---|---|
| Gemma 4 E4B | `gemma4:e4b` | `ggml-org/gemma-4-E4B-it-GGUF:Q4_0` | 5-7 GB |
| Gemma 4 12B | `gemma4:12b` | `ggml-org/gemma-4-12B-it-GGUF:Q4_0` | 7-8 GB |

## 4. Optional: character art

Without this the app works fully, with a plain interface.

In the complete edition, choose it in the setup dialog or press **Install character art**
in **Settings > Models**: the app installs ComfyUI with its own Python into its data folder
(about 15 GB, 20 to 60 minutes) and starts it when needed. Then only the SAM2 step below
remains. Otherwise:

1. Install ComfyUI with this project's nodes and models:
   [ComfyUI setup](../src-tauri/comfyui/README.md).
2. Download the SAM2 model that cuts characters out for the chat screen
   (about 470 MB). From a copy of this repository:

   ```bash
   ./scripts/download-sam2.sh
   ```

   On Windows, run it in Git Bash.
3. Restart the app with ComfyUI running. Progress appears in the **Log** panel.

## Next

- [Configuration](configuration.md): all settings and file locations
- [Troubleshooting](troubleshooting.md)
