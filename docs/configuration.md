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
| `kotoba.db` | config | All progress. Copy it, with the app closed, to back up |
| `.env` | config | Settings |
| `generated_images/` | data | Character art |
| `lora_datasets/` | data | Training images and captions |
| `models/sam2/` | data | SAM2 model |
