# Configuration

These are for servers and paths; everything else is in the app's Settings. Every setting is optional. Defaults suit llama-server on port 8080 and ComfyUI
on port 8188.

## Where to put settings

Create a file named `.env`:

| Running | File |
|---|---|
| Installed app, Windows | `%APPDATA%\com.rubans231.kotobanokizuna\.env` |
| Installed app, macOS | `~/Library/Application Support/com.rubans231.kotobanokizuna/.env` |
| Installed app, Linux | `~/.config/com.rubans231.kotobanokizuna/.env` |
| From source | `src-tauri/.env` (template: `src-tauri/.env.example`) |

Precedence: real environment variables, then `src-tauri/.env` (source builds
only), then the config folder. Restart the app after a change. Write full paths;
`~` is not expanded. On Windows, use forward slashes in paths.

## Model server

| Variable | Default | Description |
|---|---|---|
| `LOCAL_LLM_BASE_URL` | `http://localhost:8080` | Server address. Ollama: `http://localhost:11434` |
| `LOCAL_LLM_MODEL` | `local-model` | Model name. Required for Ollama, ignored by llama-server |
| `LOCAL_LLM_STRUCTURED_OUTPUT` | `grammar` | `grammar` for llama-server, `json_schema` for Ollama |
| `LOCAL_LLM_API_KEY` | none | Only if the server was started with `--api-key` |

## Engines started by the app

The app can start llama-server, ComfyUI, the voice server and speech recognition when
something needs them, and stop them again. This is on by default (**Settings > Engines**).
Anything you start yourself is used as it is and never stopped.

The complete edition has the programs inside and downloads models on first run, so it
needs none of these settings. For the lean edition, or to use your own:

| Variable | Default | Description |
|---|---|---|
| `LLAMA_SERVER_MODEL` | the one chosen in **Settings > Models** | Model file (`.gguf`) |
| `LLAMA_SERVER` | the one shipped with the app, else `llama-server` | The program |
| `LLAMA_SERVER_ARGS` | `--jinja -c 16384 -np 1` | Its options, separated by spaces. Model, address and port are added. The `16384` is the conversation length in **Settings > Models** |
| `COMFYUI_ROOT` | the one the app installed, else `~/comfy/ComfyUI` | ComfyUI's folder, also used for LoRA training |
| `COMFYUI_PYTHON` | a `.venv`, `venv` or `comfy-env` in or next to that folder | The Python that ComfyUI runs with |
| `COMFYUI_ARGS` | none | More options, e.g. `--lowvram` |

## Models

**Settings > Models** chooses the model each engine runs. It lists every model it finds in:

- `models/` in the [data folder](#file-locations), where downloads go
- `models/` next to the program, for a copy carried around on a drive
- `models/` in the repository, when running from source
- any folder or file you add there

Put a `.gguf` file in one of them and it shows up. Its name tells what it is for: with
`TTS` in it, it is a voice model; with `ASR`, `transcribe`, `parakeet`, `reazonspeech` or `whisper`, speech recognition; anything
else is a language model. Image and sound projectors (`mmproj`) are left out; they are used with their model, see below.

Without a choice, an engine runs the largest model of its kind it finds. A choice in
Settings wins over the variables above.

To download, Settings > Models lists every model the app knows, and **Run the setup
again** offers the presets. Downloads come only from Hugging Face, pinned to a commit, and
are checked against their SHA-256 before use.

For the voice server, see [Voices](voices.md#another-server).

When each one runs:

- It starts on first use. The language model also starts when you open a chat.
- It stops after its idle time, 10 minutes for the language model, 2 for ComfyUI and 5
  for the voices, and when the app closes.
- If the graphics card is full, engines without work are stopped for the next one. Work
  is never interrupted.
- If the language model still doesn't fit, as many of its layers as fit go on the card and
  the rest on the processor, or all of it on the processor when almost nothing fits. A
  notification says so and that replies are slower, and offers a lighter model that fits your
  card (one you have, else one to download). It goes back on the card by itself once there is
  room. **Settings > Engines** shows where each engine runs and what takes the card's memory
  (NVIDIA cards; without `nvidia-smi` the app can't tell, and doesn't split). Pictures drawn in the background wait until a conversation has
  paused for 3 minutes.
- During LoRA training, the language model and the voices run on the processor, which is
  slower.

Only engines on the same computer can be started. Their logs are in `logs/` in the
[data folder](#file-locations).

## ComfyUI

| Variable | Default | Description |
|---|---|---|
| `COMFYUI_BASE_URL` | `http://127.0.0.1:8188` | Server address |
| `COMFYUI_OUTPUT_DIR` | `~/comfy/ComfyUI/output` | ComfyUI's output folder. The app reads images from disk, so it must be on the same machine |
| `COMFYUI_LORAS_DIR` | `~/comfy/ComfyUI/models/loras` | Where trained LoRAs are written |

## Sprite cutout

| Variable | Default | Description |
|---|---|---|
| `SAM2_MODEL_DIR` | `models/sam2` in the [data folder](#file-locations) | Folder with the files from `scripts/download-sam2.sh` |

## LoRA training

| Variable | Default | Description |
|---|---|---|
| `KOHYA_TRAIN_SCRIPT` | bundled `train_anima_lora.sh` | Training script to run |
| `KOTOB_PYTHON` | `~/comfy/.venv/bin/python` | Python with the sd-scripts dependencies |
| `KOTOB_SD_SCRIPTS` | `~/comfy/sd-scripts` | kohya-ss/sd-scripts checkout |
| `COMFYUI_ROOT` | `~/comfy/ComfyUI` | Where the script looks for model files |
| `KOTOB_GPU_MIN_FREE_MB` | `6000` | Free VRAM required to start |
| `KOTOB_SAVE_EVERY_N_STEPS` | `50` | How often progress is saved, in case of power loss |
| `KOTOB_IGNORE_GPU` | `0` | Set to `1` to skip the VRAM check and start at once |

Training parameters (`KOTOB_NETWORK_DIM`, `KOTOB_LEARNING_RATE` and others) are
listed at the top of `src-tauri/comfyui/train_anima_lora.sh`.

## File locations

| | Config folder | Data folder |
|---|---|---|
| Windows | `%APPDATA%\com.rubans231.kotobanokizuna` | same |
| macOS | `~/Library/Application Support/com.rubans231.kotobanokizuna` | same |
| Linux | `~/.config/com.rubans231.kotobanokizuna` | `~/.local/share/com.rubans231.kotobanokizuna` |

| File | Folder | Contents |
|---|---|---|
| `kotoba.db` | config | All progress. To back up, copy `kotoba.db*` with the app closed: after a crash the newest is in `kotoba.db-wal` |
| `.env` | config | Settings |
| `generated_images/` | data | Character art |
| `lora_datasets/` | data | Training images and captions |
| `models/llm/`, `models/voice/`, `models/hearing/` | data | Downloaded models. Put your own anywhere in `models/` |
| `models/sam2/` | data | SAM2 model |
| `engines/speech/` | data | The voices, if installed with `scripts/install-voice.sh` |
| `engines/ComfyUI/`, `engines/comfy-env/`, `engines/python/` | data | ComfyUI, if the app installed it, and its Python |
| `engines/bundled/` | data | Copies of the shipped programs, on systems whose packages drop the executable bit |
| `logs/` | data | Output of the engines, from their last start |


## Pictures, sound and video in the chat

The paperclip next to a companion's chat box (also pasting, or dropping a file on the box)
shares a picture, a WAV or MP3 file, a video or a text file with the message. The model can
only look at pictures or listen if it has a **projector**, an `mmproj*.gguf` file made for it.

- Put the projector in the same folder as the model. The app passes `--mmproj` to
  llama-server by itself. With several projectors in a folder, the one whose name fits the
  model's is used.
- `LLAMA_SERVER_MMPROJ=<path>` names one; `LLAMA_SERVER_MMPROJ=none` turns it off. If
  `LLAMA_SERVER_ARGS` has `--mmproj` itself, that is used.
- With a model you start yourself, add `--mmproj` yourself.
- The app asks llama-server what it can take (`/props`). If the loaded model can't see, the
  paperclip says so and refuses pictures. Before the model has been started it is not known,
  and the server answers instead.
- Pictures are scaled to 1024 pixels and sent as JPEG. A video is four pictures from along
  it (the webview must be able to play the format). Text files are read as text, the first
  12,000 characters. The model sees what was shared with the message once; later messages
  only say that it was shared. Only a small thumbnail stays in the chat.
- The headmaster doesn't take files yet.

Projectors are not in the download catalog, which only holds files pinned by hash.
