# Character art & LoRA training

The optional pipeline that gives each companion a face and then *trains* a LoRA
so she renders consistently across images. It runs entirely on a local ComfyUI
install and a local kohya/sd-scripts checkout — no hosted generation.

> **Status:** The pipeline runs end to end, and the main causes of the
> earlier fidelity problems (LoRA injection that never took effect, a
> style-LoRA stack baked into the workflows, and an under-trained LoRA)
> have been diagnosed and fixed. Characters trained **before** these fixes
> need a full pipeline re-run (base image → views → training set → train)
> to pick them up — the old images were generated under the old
> conditions. See [known issues](#known-issues-work-in-progress) for the
> details.

<sub>[← Back to README](../README.md) · Related:
[Architecture](architecture.md) ·
[Configuration](configuration.md) ·
[ComfyUI setup](../src-tauri/comfyui/README.md)</sub>

## Why a LoRA

Image generation from a text description alone won't keep a character looking
like *themselves* — the same prompt drifts between images. A **LoRA** (a small
adapter trained on a set of images of *one* character) teaches the model that
character's face/outfit, so you can then summon a consistent version of her on
demand. That's the whole point: portrait a companion, train a LoRA on the
portraits, and she becomes reproducible.

## The pipeline stages

`runLoraPipelineForCharacter` (`src/lib/loraPipeline.ts`) walks a character
through stages, **resuming** from wherever it last stopped (each stage runs only
if its output isn't already present, so an app restart mid-pipe doesn't lose
hours of work):

| Stage | What it does |
|---|---|
| `base_image` | Generates one **character reference sheet** — A-pose, full body, neutral, white background — via the `t2i_base` workflow. This becomes the seed for everything else. |
| `view_profiles` | Generates two **IPAdapter-anchored** views (front and back) using the base image as reference (`single_ipa` workflow), so the same character is established from both sides. |
| `training_set` | Generates **24 training images** anchored to the view profiles (`double_ipa`), composed ~**40% close-up / 40% upper-body / 20% full-body** across a set of pose/expression variants. |
| `training` | Assembles a kohya-style **dataset** (numbered images + 3-segment `|||` captions + `dataset_config.toml`) and shells out to your training script to produce the `.safetensors` LoRA. The LoRA path is persisted as soon as training returns, so a crash afterward resumes at the next step, not a retrain. |
| `complete` / `failed` | Terminal states. Before a character is marked `complete`, the pipeline generates one **verification image** using *only* the freshly trained LoRA (prompt mirroring the training captions, no other LoRAs, no style tokens) — if that image doesn't look like the character, the training itself is the problem, not any downstream workflow. The exact prompt to reuse for manual ComfyUI checks is logged at the same time. `failed` stores the error so the queue can move on. |

**Per character, sequential.** The queue (`src/lib/loraQueue.ts`) trains **one
character at a time** — never in parallel, since they'd fight over the same
GPU. It targets exactly the companions you *actually own right now* that don't
already have a completed LoRA (the curated starter plus any gacha/random
pulls), processes them in order, and is safe to call repeatedly (it's a no-op if
already running). A failure on one character is recorded and the queue moves to
the next.

### The trigger word

Each character gets an invented **trigger token**, not her display name —
`buildTriggerWord` takes the first 6 letters of the name plus the last 4 of the
character ID (e.g. `rin_slang` → `rin` + `lang` → `rinlang`). Training docs
recommend an invented, association-free token, so the LoRA binds to *that token*
rather than to a word the text encoder already has meaning for. The token is
stored in the pipeline state and used in the captions.

### Where things live

Everything is written to the **app data dir** (not the repo), resolved internally
by the backend so the frontend never passes writable paths:

- Generated images → `<app_data_dir>/generated_images/`
- LoRA datasets → `<app_data_dir>/lora_datasets/{character_id}/`
- Trained LoRAs → `COMFYUI_LORAS_DIR` (default `~/comfy/ComfyUI/models/loras`)

Pipeline state (stage, trigger word, every artifact path, error) is persisted in
the `character_lora_pipeline` table, which is also what the **Log** panel
(top-right) streams progress from.

### Training against the right checkpoint

The dataset is built with `use_quality_tags=false` and the script trains against
the **Aesthetic** checkpoint (`anima-aesthetic-v1.1.safetensors`) — the *same*
checkpoint the generation workflows use at inference, so a trained LoRA lines up
with the base it's applied to. (Training against Anima-Base instead would need
`use_quality_tags=true`; see the notes in
[`src-tauri/comfyui/README.md`](../src-tauri/comfyui/README.md).)

## Training is deferred, not fatal

Only the final `training` step needs your Kohya script. The base image, view
profiles, training set, and assembled dataset are all **reusable artifacts** that
generate fine without it. So if `KOHYA_TRAIN_SCRIPT` isn't configured, the
pipeline **defers training** — it stays in the `training` stage (nothing is lost)
and logs *"images + dataset ready — LoRA training deferred (set KOHYA_TRAIN_SCRIPT
and re-run)"*. The `lora_training_preflight` command is what fails fast so the
app knows to defer rather than burn GPU time on a set that can't be trained.
Once you set the script, re-running resumes right at the training step.

## Chat scenes, sprites & splash art

On top of the LoRA pipeline, each companion gets three generated images. They
are painted in the background by a small queue (`src/lib/artQueue.ts`), saved
under `<app_data_dir>/generated_images/`, tracked in the `character_art` table,
and everything is optional - with no ComfyUI the app just shows its plain UI.

| Image | Where it shows | Generated with |
|---|---|---|
| **Chat scene** (1344x768) | Behind the chat, one per companion. Built from her `backgroundScenePrompt` (calm vs. dynamic per her `backgroundStyle`), with no character in frame. | `t2i_base`, no LoRA - it has no character in it, so it's generated once. |
| **Sprite** (896x1152, transparent) | Layered over the scene on the right of the chat, PNGtuber-style: idle breathing, a sway while she's "typing", a bounce when she replies. | Her LoRA, on a flat green background that Rust then cuts out (see below). |
| **Splash art** (832x1216) | The gacha / random-banner reveal; click for full size. Dramatic flair scales with rarity. | Her LoRA, full body, with her scene as the setting. |

**When they're painted.** At app start for anyone you own and who is missing
art; right after a pull (splash first, jumping the queue); and again after her
LoRA finishes training (below).

### Which identity source is used

A character has no LoRA until her training run finishes - which only happens
for companions you already own and takes hours - so a splash drawn at pull time
can't use it. Sprite and splash art therefore use the best source available
*at that moment*, recorded in `sprite_source` / `splash_source`:

1. **`lora`** - her trained LoRA (0.8 strength, trigger word + visual tags, no style tokens).
2. **`ipadapter`** - her base reference image through `single_ipa`, once the pipeline's first stage has produced it.
3. **`prompt`** - text description only.

When the LoRA queue completes a character, anything drawn from a lower source
is redrawn from the LoRA. Until then the splash lightbox labels it a preview.
Pulling does **not** start the LoRA queue by itself (it still runs at app
start, as before), so a new character's art stays a preview until the next
launch unless you call `processLoraQueue()` yourself.

### GPU sharing

ComfyUI queues its own jobs, so art generation can overlap the pipeline's image
stages. It can't overlap the Kohya training run, though - that needs the VRAM.
`src/lib/gpuGate.ts` wraps the `train_character_lora` call; art jobs wait for
it to finish and then resume. A splash for a character you pull mid-training
appears once training ends.

### Sprite cutout

No ComfyUI background-removal node is involved. The sprite prompt asks for a
flat green background, and `src-tauri/src/ai/cutout.rs` removes it: it samples
the key colour from the image border, drops the connected background (plus any
large enclosed gaps, e.g. between an arm and the torso), softens the anti-aliased
edge and un-mixes the key colour from it, and trims to the character. If the
border isn't a flat colour, or nothing is left, it errors instead of returning
a bad cutout, and the sprite job re-rolls (3 attempts). The thresholds are
constants at the top of that file.

### Plumbing

- `generate_character_image` takes optional `width`/`height` (needs
  `width_node_id`/`height_node_id` in the workflow's config - the ones for
  `t2i_base`, `single_ipa`, `double_ipa` and `four_ipa` point at the `easy int`
  nodes `68`/`71`) and `cutout`.
- The webview loads the images through Tauri's asset protocol, scoped to
  `$APPDATA/generated_images/**` in `tauri.conf.json` (`protocol-asset` feature
  in `Cargo.toml`).
- Migration `011_character_art_sprites.sql` adds the sprite path and the two
  `*_source` columns.

## Known issues (work in progress)

- **Fidelity (diagnosed, fixed — retrain to pick it up).** Earlier trained
  LoRAs didn't resemble their characters. Root causes found and fixed:
  1. **LoRA injection was a silent no-op.** The app appended `<lora:...>`
     tags to the LoraManager node's `text` widget, but the node does
     `del text` at queue time and loads only the `active: true` entries of
     its `loras` list. The app now replaces that list directly.
  2. **A style stack was baked into the workflow files.** The exports
     shipped with a style LoRA active (`pile_epoch_20` at 1.0 — plus a
     17-LoRA stack in the text widget), so every generation, including the
     24 training images, ran with it. The app now clears the list on every
     generation: base runs are pure Anima-Aesthetic, LoRA runs are exactly
     "base + character LoRA".
  3. **The LoRA was under-trained.** `num_repeats` was scaled to ~1800
     *sample* steps, but the script trains at 4x gradient accumulation, so
     that was only ~450 optimizer updates — far below the 1500-2000 a
     character LoRA needs. It now targets optimizer updates directly
     (24 images → `num_repeats = 25`).
  4. **Rank too low.** Default `network_dim` raised 16 → 32 so the trigger
     can bind to the character's full identity (palette + outfit).
  
  When testing a LoRA manually, keep the run clean: only the character
  LoRA active (0.7-0.8 strength), and no style tokens that contradict the
  design in the prompt (e.g. "sketch", "pale colors") — style tokens and
  other LoRAs override the character. The verification image the pipeline
  generates after training shows the exact prompt to reuse.
- **VRAM.** Training is memory-hungry. The training script ships a GPU guard
  (it refuses to start unless enough VRAM is free, overridable via
  `KOTOB_IGNORE_GPU`). Running the local LLM *and* a LoRA train at the same time
  on one GPU will often not fit — stop the model server first.

To set up the ComfyUI + kohya environment the pipeline expects, follow
[`src-tauri/comfyui/README.md`](../src-tauri/comfyui/README.md). For how the
app talks to ComfyUI and the local LLM in general, see
[Architecture](architecture.md).
