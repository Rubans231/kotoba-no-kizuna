# Character art

What the app generates with ComfyUI, and when. To set it up, see
[ComfyUI setup](../src-tauri/comfyui/README.md).

## Images

| Image | Size | Shown |
|---|---|---|
| Chat scene | 1344×768 | Behind the chat |
| Sprite | 896×1152, transparent | Over the chat scene |
| Splash art | 832×1216 | Gacha reveal |

Missing images are generated at app start for companions you own, and after each
pull. Progress appears in the **Log** panel.

Sprites and splash art use the best source available, and are redrawn when a better one
appears:

1. `lora`: the companion's trained LoRA, if [LoRA training](#lora-training-experimental) is
   turned on
2. `ipadapter`: up to four reference images at once: portrait, front view, face and upper
   body. This is the default
3. `prompt`: the text description only

If a LoRA file is missing from disk, the app uses the next source until it is trained again.

## Sprite cutout

SAM 2.1 separates the character from any background. It runs on the CPU and takes
5-10 seconds per image. Install the model with `./scripts/download-sam2.sh`.
Without it, sprites are skipped and other art still works.

Held objects can be lost on busy backgrounds, so the sprite prompt asks for a
plain one. If no character is found, the image is generated again, up to 3 times.

| File | Role |
|---|---|
| `src-tauri/src/ai/sam2.rs` | Finds the character |
| `src-tauri/src/ai/cutout.rs` | Refines the edge, recovers held objects, trims |

## Reference images

Drawn at app start, one companion at a time, and continued after a restart.

| Stage | Output |
|---|---|
| `base_image` | Full-body reference portrait |
| `view_profiles` | Front and back views |
| `training_set` | 24 images: 40% close-up, 40% upper body, 20% full body |
| `training` | None; all images are ready |
| `complete` | LoRA file and one test image made with only the LoRA |
| `failed` | Error recorded; the next companion starts |

## LoRA training (experimental)

Off by default. Turn it on in **Settings → Character art**. It trains one companion at a
time from her reference images.

**Pause** in the top bar or in Settings saves the progress and frees the GPU. It stays paused
until you press **Resume**, also after a restart.

Training starts when the GPU has enough free memory, and a companion whose LoRA file is
missing is trained again. The full output of the last run is in `training.log` in her
dataset folder.

Training can be interrupted at any time. Closing the app, a crash or Ctrl+C makes the
trainer save after its current step and stop; the next run continues from there. Power
loss costs at most 50 steps. The saved state is in `checkpoints/` in the dataset folder.
It is deleted when training finishes, or when the training images change.

Image generation waits while training runs, so pause it to generate images. A companion
whose training fails is tried again when the app starts.

Training uses `anima-aesthetic-v1.1`, the same model as generation. To train
against Base, set `KOTOB_ANIMA_DIT` to the Base file and pass
`useQualityTags: true` in `src/lib/loraPipeline.ts`.

### Test a LoRA by hand

1. Copy the prompt that the **Log** panel prints after training.
2. In ComfyUI, enable only that LoRA, at strength 0.7-0.8.
3. Leave out style words such as "sketch" or "pale colors".

LoRAs trained before 5 September 2026 were affected by bugs since fixed. Delete those
files and restart the app to train them again.
