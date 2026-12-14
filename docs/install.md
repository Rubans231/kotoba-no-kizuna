# Install

Set up the app and a local model server. Everything runs on your machine.

1. [Install the app](#1-install-the-app)
2. [Set up a model server](#2-set-up-a-model-server): llama-server or Ollama
3. [Optional: character art](#3-optional-character-art)

To run from source instead, see [Development](development.md).

## Requirements

| | Minimum |
|---|---|
| Windows | 10 or 11, x64 |
| macOS | 14, Apple Silicon |
| Linux | x64, glibc 2.38, WebKitGTK 4.1 (Ubuntu 24.04, Debian 13, Fedora 39 or newer) |
| Memory for the model | About 8 GB of VRAM, or RAM if running on the CPU |

## 1. Install the app

Download the file for your system from
[Releases](https://github.com/Rubans231/kotoba-no-kizuna/releases).

**Windows**: run the `.exe` installer. Builds are unsigned, so SmartScreen may
warn: choose **More info → Run anyway**.

**macOS**: open the `.dmg` and drag the app to Applications. Builds are not
notarized, so clear the quarantine flag once:

```bash
xattr -dr com.apple.quarantine "/Applications/kotoba-no-kizuna.app"
```

**Ubuntu / Debian**

```bash
sudo apt install ./kotoba-no-kizuna_*_amd64.deb
```

**Fedora**

```bash
sudo dnf install ./kotoba-no-kizuna-*.x86_64.rpm
```

**Other Linux**

```bash
chmod +x kotoba-no-kizuna_*_amd64.AppImage
./kotoba-no-kizuna_*_amd64.AppImage
```

On Arch, or if the window is blank or crashes on Wayland, start it with:

```bash
GDK_BACKEND=x11 WEBKIT_DISABLE_DMABUF_RENDERER=1 ./kotoba-no-kizuna_*_amd64.AppImage
```

## 2. Set up a model server

Use **one** of these. llama-server needs no app configuration and is what the app is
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
llama-server -hf ggml-org/gemma-4-E4B-it-GGUF:Q4_0 -c 8192 --port 8080
```

To use a GGUF file you already have, replace `-hf ...` with `-m /path/to/model.gguf`.

<details>
<summary>Tested configuration</summary>

All testing was done with Gemma 4 E4B (Q8) on llama-server with these flags:

```bash
llama-server -m Gemma-4-E4B.gguf \
  --jinja \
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

## 3. Optional: character art

Without this the app works fully, with a plain interface.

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
