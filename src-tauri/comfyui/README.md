# ComfyUI setup (optional)

ComfyUI generates character art: portraits, chat scenes, chat sprites and gacha
splash art. The app runs without it.

1. [Install ComfyUI](#1-install)
2. [Install missing nodes and models in the web UI](#2-install-whats-missing-in-the-web-ui)
3. [Verify](#3-verify)
4. [Optional: LoRA training](#optional-lora-training)

Tested with ComfyUI 0.48, comfy-cli 1.31 and Python 3.12 on Arch Linux with an
RTX 4070 Ti (12 GB), with llama-server running on the same GPU.

## Requirements

- Python 3.10 or newer (3.12 recommended) and Git
- A GPU. Tested on an NVIDIA card with 12 GB of VRAM
- About 8 GB of disk for models, plus about 10 GB for ComfyUI and PyTorch

The Anima models and the IP-Adapter weights are licensed for
**non-commercial use**: [license](https://huggingface.co/circlestone-labs/Anima/blob/main/LICENSE.md).

## 1. Install

Already have ComfyUI in `~/comfy/ComfyUI`? Activate its environment and run only the
last command of each block; it adds what is missing.

Run these from `src-tauri/comfyui/` in a copy of this repository.

**Linux / macOS**

```bash
python3 -m venv ~/comfy/comfy-env
source ~/comfy/comfy-env/bin/activate
pip install comfy-cli
python setup_comfyui.py --gpu nvidia
```

**Windows** (PowerShell)

```powershell
py -3.12 -m venv $HOME\comfy\comfy-env
& $HOME\comfy\comfy-env\Scripts\Activate.ps1
pip install comfy-cli
python setup_comfyui.py --gpu nvidia
```

For `--gpu`, use `nvidia`, `amd`, `m-series` (Apple Silicon) or `cpu`.

| Option | Effect |
|---|---|
| `--base` | Also download `anima-base-v1.0`, for training against Base |
| `--extras` | Also install node packs that are useful by hand but not used by the app |
| `--workspace PATH` | Install somewhere other than `~/comfy/ComfyUI`. Then set the paths in [Configuration](../../docs/configuration.md#comfyui) |

The script is safe to re-run. It keeps an existing ComfyUI, adds what is missing and
downloads incomplete models again.

Start ComfyUI, and restart it whenever you add nodes:

```bash
comfy --workspace="$HOME/comfy/ComfyUI" launch
```

## 2. Install what's missing in the web UI

1. Open <http://127.0.0.1:8188>.
2. Drag `workflows/single_ipa.json` from this folder onto the canvas. It uses every
   node and model the app needs.
3. Open the **Workflow Overview** panel on the right and select the **Issues** tab.
4. Under **Missing Node Packs**, press **Install All**.
5. Under **Missing Models**, press **Download all**. Put any model without a download
   button in the folder listed under [Models](#models).
6. Restart ComfyUI, reload the page, and repeat until **Issues** is empty.

If there is no install button, Node Manager is off. `comfy launch` turns it on. When
starting ComfyUI with `python main.py`, add `--enable-manager`.

The Issues tab does not cover everything:

| Not handled by the Issues tab | Do this |
|---|---|
| `beta57` scheduler, shown only as an invalid value | Install [RES4LYF](https://github.com/ClownsharkBatwing/RES4LYF) |
| Two packs offer the AnimaIPAdapter nodes | Choose **ComfyUI-Anima_IP-Adapter**, not `comfyui-anima-ipadapter` |
| SigLIP2 image encoder | Download it: see [Models](#models) |
| Models that were only partly downloaded | Run the check below |
| The same pack in two folders, such as `ComfyUI-Easy-Use` and `comfyui-easy-use` | Delete one, then restart ComfyUI |

`setup_comfyui.py` handles all of these except deleting duplicates.

## 3. Verify

With ComfyUI running, in a second terminal with the same environment activated:

```bash
python setup_comfyui.py --check
```

It prints `OK`, or lists every missing node, option and model. To fix what it lists,
run `python setup_comfyui.py`, restart ComfyUI, and check again.

Then start the app. It generates missing art automatically; follow it in the **Log**
panel. The first image takes longest because the models have to load.

## Manual installation

For an existing ComfyUI, or if you prefer to run comfy-cli yourself.

### Custom nodes

Every pack in this table is required. ComfyUI rejects a workflow if any node or
option in it is unknown.

| Pack | Provides |
|---|---|
| `comfyui-impact-pack` | ImpactWildcardProcessor, ImpactSwitch, ToDetailerPipe, SAMLoader |
| `comfyui-impact-subpack` | UltralyticsDetectorProvider |
| `comfyui-image-saver` | Image Saver Simple, Image Saver Metadata, Input Parameters |
| `comfyui-lora-manager` | Lora Loader, TriggerWord Toggle |
| `comfyui-ppm` | CLIPNegPip |
| `comfyui-easy-use` | easy int, easy showAnything |
| `comfyui-kjnodes` | WidgetToString, ImageResizeKJv2 |
| `rgthree-comfy` | Seed (rgthree) |
| [`RES4LYF`](https://github.com/ClownsharkBatwing/RES4LYF) | `beta57` scheduler |
| [`ComfyUI-Anima_IP-Adapter`](https://github.com/LuciferTC9527/ComfyUI-Anima_IP-Adapter) | AnimaIPAdapterLoader, AnimaIPAdapterApply |

```bash
comfy node install comfyui-impact-pack comfyui-impact-subpack comfyui-image-saver \
  comfyui-lora-manager comfyui-ppm comfyui-easy-use comfyui-kjnodes rgthree-comfy
comfy node install https://github.com/ClownsharkBatwing/RES4LYF
comfy node install https://github.com/LuciferTC9527/ComfyUI-Anima_IP-Adapter
```

> Do not install `Wenaka2004/comfyui-anima-ipadapter`. Its nodes have the same
> names but different inputs, and the workflows fail with it.

Optional packs, not used by the app: `ComfyUI-GGUF`,
`ComfyUI_Comfyroll_CustomNodes`, `ComfyUI-Danbooru-Gallery`, and
`comfyui_ultimatesdupscale` (for `t2i_upscale.json`).

### Models

| File | Folder in `ComfyUI/models/` | Size | Needed for |
|---|---|---|---|
| [`anima-aesthetic-v1.1.safetensors`](https://huggingface.co/circlestone-labs/Anima/tree/main/split_files/diffusion_models) | `diffusion_models` | 4.2 GB | Generation and training |
| [`qwen_3_06b_base.safetensors`](https://huggingface.co/circlestone-labs/Anima/tree/main/split_files/text_encoders) | `text_encoders` | 1.2 GB | Generation and training |
| [`qwen_image_vae.safetensors`](https://huggingface.co/circlestone-labs/Anima/tree/main/split_files/vae) | `vae` | 0.3 GB | Generation and training |
| [`ip_adapter-Character_Reference-10.safetensors`](https://huggingface.co/LuciferTC/Anima-IP-Adapter/tree/main) | `ipadapter` | 0.5 GB | Reference images |
| [`model.safetensors`, `config.json`](https://huggingface.co/google/siglip2-base-patch16-512/tree/main) | `siglip2/siglip2-base-patch16-512` | 1.5 GB | Reference images |
| [`anima-base-v1.0.safetensors`](https://huggingface.co/circlestone-labs/Anima/tree/main/split_files/diffusion_models) | `diffusion_models` | 4.2 GB | Optional: training against Base |

With comfy-cli, `--relative-path` starts at the ComfyUI folder, so include `models/`:

```bash
A=https://huggingface.co/circlestone-labs/Anima/resolve/main/split_files
comfy model download --relative-path models/diffusion_models --url $A/diffusion_models/anima-aesthetic-v1.1.safetensors
comfy model download --relative-path models/text_encoders --url $A/text_encoders/qwen_3_06b_base.safetensors
comfy model download --relative-path models/vae --url $A/vae/qwen_image_vae.safetensors
comfy model download --relative-path models/ipadapter --url https://huggingface.co/LuciferTC/Anima-IP-Adapter/resolve/main/ip_adapter-Character_Reference-10.safetensors
S=https://huggingface.co/google/siglip2-base-patch16-512/resolve/main
comfy model download --relative-path models/siglip2/siglip2-base-patch16-512 --url $S/model.safetensors
comfy model download --relative-path models/siglip2/siglip2-base-patch16-512 --url $S/config.json
```

Download SigLIP2 before starting the app. Otherwise the IP-Adapter node fetches it during
the first render, which can exceed the app's 5-minute limit per image.

If a download was interrupted, delete the file and download it again. ComfyUI lists
incomplete files as if they were fine and fails when it loads them.

## Optional: LoRA training

Trains a LoRA per companion so they look the same in every image. Requires
Linux (or WSL2 running the whole app) and an NVIDIA GPU.

1. Install [kohya-ss/sd-scripts](https://github.com/kohya-ss/sd-scripts) in its
   own environment:

   ```bash
   git clone https://github.com/kohya-ss/sd-scripts ~/comfy/sd-scripts
   python3.12 -m venv ~/comfy/.venv
   ~/comfy/.venv/bin/pip install torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu128
   ~/comfy/.venv/bin/pip install -r ~/comfy/sd-scripts/requirements.txt
   ```

2. If you used other locations, set the paths in
   [Configuration](../../docs/configuration.md#lora-training).
3. Free the GPU before training starts: stop the model server if it shares the card.
4. Restart the app. It trains companions you own one at a time; each takes hours.
5. Back up the finished files in `ComfyUI/models/loras/`. Reinstalling ComfyUI
   deletes them.

Until the script can run, the app still prepares the training images and waits.
To use your own script, follow the contract in `train_anima_lora.sh.example` and
set `KOHYA_TRAIN_SCRIPT`.

## Workflow reference

`workflows/` holds API-format exports. `configs/` maps each one's node IDs.

| Workflow | Used for | Submitted by the app |
|---|---|---|
| `t2i_base` | First portrait, chat scenes, all LoRA generation | Yes |
| `single_ipa` | One reference image | Yes |
| `double_ipa` | Two reference images | Yes |
| `four_ipa` | Four reference images | Supported, not scheduled |
| `i2i` | Image to image | Supported, not scheduled |
| `t2i_upscale` | Upscaling | No, manual use |
| `regional` | Regional prompting | No, manual use |

To replace a workflow:

1. In ComfyUI, export with **File → Export (API)** and save over the file in `workflows/`.
2. Update the node IDs in the matching file in `configs/`.
3. Run `python setup_comfyui.py --check`.

| Config field | Node it points to |
|---|---|
| `positive_prompt_node_id`, `negative_prompt_node_id` | ImpactWildcardProcessor |
| `lora_tag_node_id` | Lora Loader (LoraManager). The app replaces its LoRA list on every run |
| `width_node_id`, `height_node_id` | `easy int`. Required for custom sizes |
| `ipadapter_image_node_ids`, `input_image_node_id` | LoadImage |
| `output_node_id`, `output_filename_node_id`, `output_path_node_id` | Image Saver Simple |

## See also

- [Character art](../../docs/art-and-lora.md): what gets generated and when
- [Troubleshooting](../../docs/troubleshooting.md#character-art)
