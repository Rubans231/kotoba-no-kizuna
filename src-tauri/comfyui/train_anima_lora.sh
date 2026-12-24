#!/usr/bin/env bash
#
# train_anima_lora.sh — Train an Anima character LoRA with kohya-ss/sd-scripts.
#
# Output is kohya's native LoRA format (lora_unet_* / lora_down / lora_up), which
# ComfyUI loads directly - comfy/lora.py builds its key_map from the real model
# keys (dots -> underscores, prefixed lora_unet_), so no conversion step is needed.
#
# This is the DEFAULT training script: lora_training.rs resolves KOHYA_TRAIN_SCRIPT
# to <comfyui dir>/train_anima_lora.sh when the env var is unset, so creating this
# file is enough (no env var required).
#
# Contract (parsed by src-tauri/src/ai/lora_training.rs::train_lora):
#   train_anima_lora.sh <dataset_dir> <output_dir> <trigger_word>
#     $1 dataset_dir  numbered images + matching .txt captions + dataset_config.toml
#                      (written by the app; do NOT regenerate it here)
#     $2 output_dir   where the final .safetensors is written (created if missing)
#     $3 trigger_word unique token embedded in captions, also the output filename
#
# On success the final .safetensors path is printed as the LAST line of stdout
# (train_lora parses it from there, falling back to scanning output_dir).
#
# Pausing: when <dataset_dir>/pause appears, or the app ($KOTOBA_APP_PID) goes
# away, training saves its state after the current step and the script exits
# with status 75. Running the script again continues from there. State is also
# saved every KOTOB_SAVE_EVERY_N_STEPS steps, which covers power loss and kill -9.
# Everything is kept in <dataset_dir>/checkpoints until training finishes.
#
# We train against the AESTHETIC checkpoint (anima-aesthetic-v1.1) — the same one
# the generation workflows use at inference — so the LoRA delta lines up with the
# base it's applied to. Its training data had quality tags stripped, so the dataset
# must be built with use_quality_tags=false (see loraPipeline.ts).

set -euo pipefail

log() { printf '[train] %s\n' "$*" >&2; }
die() { printf '[train][error] %s\n' "$*" >&2; exit 1; }

DATASET_DIR="${1:?usage: train_anima_lora.sh <dataset_dir> <output_dir> <trigger_word>}"
OUTPUT_DIR="${2:?usage: train_anima_lora.sh <dataset_dir> <output_dir> <trigger_word>}"
TRIGGER_WORD="${3:?usage: train_anima_lora.sh <dataset_dir> <output_dir> <trigger_word>}"

# --- Locations (env-overridable; defaults match comfyui/README.md) -----------------
PYTHON="${KOTOB_PYTHON:-$HOME/comfy/.venv/bin/python}"
SD_SCRIPTS_DIR="${KOTOB_SD_SCRIPTS:-$HOME/comfy/sd-scripts}"
COMFYUI_ROOT="${COMFYUI_ROOT:-$HOME/comfy/ComfyUI}"

# Trained against Aesthetic (matches inference). To target Base instead, set
# KOTOB_ANIMA_DIT to the base checkpoint AND rebuild the dataset with
# use_quality_tags=true (Base's training data kept quality tags).
ANIMA_DIT="${KOTOB_ANIMA_DIT:-${COMFYUI_ROOT}/models/diffusion_models/anima-aesthetic-v1.1.safetensors}"
QWEN3="${KOTOB_QWEN3:-${COMFYUI_ROOT}/models/text_encoders/qwen_3_06b_base.safetensors}"
VAE="${KOTOB_VAE:-${COMFYUI_ROOT}/models/vae/qwen_image_vae.safetensors}"

# --- Training hyperparameters (env-overridable) --------------------------------
# Rank 32: 16 proved too thin to bind the trigger to a character's full
# identity (palette + outfit) on the 14B Anima DiT. Drop back to 16 via
# KOTOB_NETWORK_DIM for a smaller/faster LoRA if you don't need the capacity.
NETWORK_DIM="${KOTOB_NETWORK_DIM:-32}"
NETWORK_ALPHA="${KOTOB_NETWORK_ALPHA:-16}"
LEARNING_RATE="${KOTOB_LEARNING_RATE:-1e-4}"
OPTIMIZER_TYPE="${KOTOB_OPTIMIZER_TYPE:-adafactor}"
OPTIMIZER_ARGS="${KOTOB_OPTIMIZER_ARGS:-relative_step=False scale_parameter=False warmup_init=False}"
LR_SCHEDULER="${KOTOB_LR_SCHEDULER:-constant}"
MAX_TRAIN_EPOCHS="${KOTOB_MAX_TRAIN_EPOCHS:-10}"
TRAIN_BATCH_SIZE="${KOTOB_TRAIN_BATCH_SIZE:-1}"
GRAD_ACCUM="${KOTOB_GRADIENT_ACCUM_STEPS:-4}"
BLOCKS_TO_SWAP="${KOTOB_BLOCKS_TO_SWAP:-20}"
SEED="${KOTOB_SEED:-42}"
# The last two states are kept, a few hundred MB each.
SAVE_EVERY_N_STEPS="${KOTOB_SAVE_EVERY_N_STEPS:-50}"

readonly EXIT_PAUSED=75
PAUSE_FILE="${DATASET_DIR}/pause"
CHECKPOINTS="${DATASET_DIR}/checkpoints"

# --- Preflight -----------------------------------------------------------------
[[ -x "$PYTHON" ]] || die "training tools not installed: no python at $PYTHON. Run: python setup_comfyui.py --training (or set KOTOB_PYTHON)"
[[ -f "$SD_SCRIPTS_DIR/anima_train_network.py" ]] || die "training tools not installed: no sd-scripts at $SD_SCRIPTS_DIR. Run: python setup_comfyui.py --training (or set KOTOB_SD_SCRIPTS)"
[[ -f "$ANIMA_DIT" ]] || die "Anima DiT not found: $ANIMA_DIT (set KOTOB_ANIMA_DIT)"
[[ -f "$QWEN3" ]] || die "Qwen3 encoder not found: $QWEN3 (set KOTOB_QWEN3)"
[[ -f "$VAE" ]] || die "VAE not found: $VAE (set KOTOB_VAE)"

DATASET_CONFIG="${DATASET_DIR}/dataset_config.toml"
[[ -f "$DATASET_CONFIG" ]] || die "dataset_config.toml missing in $DATASET_DIR (the app writes it - don't train an empty dir)"
IMG_COUNT="$(find "$DATASET_DIR" -maxdepth 1 -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) | wc -l | tr -d ' ')"
[[ "$IMG_COUNT" -gt 0 ]] || die "no training images found in $DATASET_DIR"

mkdir -p "$OUTPUT_DIR" "$CHECKPOINTS"

app_is_gone() {
  [[ -n "${KOTOBA_APP_PID:-}" ]] && [[ "$(ps -o ppid= -p $$ | tr -d ' ')" != "$KOTOBA_APP_PID" ]]
}
should_pause() { [[ -e "$PAUSE_FILE" ]] || app_is_gone; }

# After a crash the previous run may still be saving. Wait for it.
exec 9>"${CHECKPOINTS}/.lock"
until flock -w 1 9; do
  if should_pause; then exit "$EXIT_PAUSED"; fi
done

# --- GPU guard: fail fast instead of OOMing hours into a run -------------------
MIN_FREE_MB="${KOTOB_GPU_MIN_FREE_MB:-6000}"
if command -v nvidia-smi >/dev/null 2>&1; then
  if FREE_MB="$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits 2>/dev/null | head -n1)"; then
    if [[ "$FREE_MB" =~ ^[0-9]+$ ]] && (( FREE_MB < MIN_FREE_MB )) && [[ "${KOTOB_IGNORE_GPU:-0}" != "1" ]]; then
      die "only ${FREE_MB} MiB free on GPU (< ${MIN_FREE_MB} MiB needed). Free up VRAM (close ComfyUI / the local LLM, etc.), or set KOTOB_IGNORE_GPU=1 to override."
    fi
  fi
fi

# Fully offline: every model is passed by local path, so never touch the HF hub.
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
export HF_DATASETS_OFFLINE=1

# --- Output naming -------------------------------------------------------------
# kohya's native format (lora_unet_* / lora_down / lora_up) - see above, ComfyUI
# loads that directly. Only the finished LoRA goes to OUTPUT_DIR, so ComfyUI and
# the app never pick up a half-trained one.
FINAL_LORA="${OUTPUT_DIR}/${TRIGGER_WORD}.safetensors"

# --- Resume point --------------------------------------------------------------
# sd-scripts can't resume mid-run with gradient accumulation: it multiplies the
# saved step by the accumulation steps before working out the epoch, skips past
# the end and reports success. So each run trains only the steps that are left,
# in its own folder named after the steps done before it:
#   checkpoints/from-<done>/<name>-step<n>-state    = done + n steps
NUM_REPEATS="$(sed -n 's/^num_repeats *= *\([0-9]*\).*/\1/p' "$DATASET_CONFIG" | head -n1)"
BATCHES=$(( (IMG_COUNT * ${NUM_REPEATS:-1} + TRAIN_BATCH_SIZE - 1) / TRAIN_BATCH_SIZE ))
TOTAL_STEPS=$(( (BATCHES + GRAD_ACCUM - 1) / GRAD_ACCUM * MAX_TRAIN_EPOCHS ))

DONE_STEPS=0
RESUME_STATE=""
for state in "$CHECKPOINTS"/from-*/*-step*-state; do
  # Written last, so without it the state is incomplete.
  [[ -s "$state/random_states_0.pkl" ]] || continue
  base="$(basename "$(dirname "$state")")"
  step="${state##*-step}"
  steps=$(( 10#${base#from-} + 10#${step%-state} ))
  if (( steps > DONE_STEPS )); then
    DONE_STEPS=$steps
    RESUME_STATE="$state"
  fi
done

# Paused on the very last step: one more is needed to write the final file.
STEPS_LEFT=$(( TOTAL_STEPS > DONE_STEPS ? TOTAL_STEPS - DONE_STEPS : 1 ))

# Drop everything except the state to continue from.
for dir in "$CHECKPOINTS"/from-*; do
  [[ -d "$dir" && "$dir" != "$(dirname "${RESUME_STATE:-/}")" ]] && rm -rf "$dir"
done
if [[ -n "$RESUME_STATE" ]]; then
  find "$(dirname "$RESUME_STATE")" -mindepth 1 -maxdepth 1 ! -path "$RESUME_STATE" -exec rm -rf {} +
fi

RUN_OUTPUT="${CHECKPOINTS}/from-${DONE_STEPS}"
RUN_DIR="${RUN_OUTPUT}/${TRIGGER_WORD}_run"   # sd-scripts' --run_control folder
mkdir -p "$RUN_OUTPUT"
rm -rf "$RUN_DIR"

# --- Train ---------------------------------------------------------------------
log "training Anima LoRA (dim=${NETWORK_DIM} alpha=${NETWORK_ALPHA} lr=${LEARNING_RATE} opt=${OPTIMIZER_TYPE} steps=${TOTAL_STEPS})"
log "DiT=${ANIMA_DIT}"
log "Qwen3=${QWEN3}"
log "VAE=${VAE}"
log "dataset=${DATASET_DIR} (${IMG_COUNT} images) -> ${OUTPUT_DIR}"

# Parsed by lora_training.rs to turn this run's steps into overall progress.
log "resume-offset ${DONE_STEPS}"

cd "$SD_SCRIPTS_DIR"

TRAIN_CMD=(
  "$PYTHON" anima_train_network.py
  --pretrained_model_name_or_path "$ANIMA_DIT"
  --qwen3 "$QWEN3"
  --vae "$VAE"
  --dataset_config "$DATASET_CONFIG"
  --network_module networks.lora_anima
  --network_train_unet_only
  --network_dim "$NETWORK_DIM"
  --network_alpha "$NETWORK_ALPHA"
  --optimizer_type "$OPTIMIZER_TYPE"
  --learning_rate "$LEARNING_RATE"
  --lr_scheduler "$LR_SCHEDULER"
  --train_batch_size "$TRAIN_BATCH_SIZE"
  --gradient_accumulation_steps "$GRAD_ACCUM"
  --max_train_steps "$STEPS_LEFT"
  --mixed_precision bf16
  --save_model_as safetensors
  --save_precision fp16
  --gradient_checkpointing
  --cache_latents
  --qwen_image_vae_2d
  --blocks_to_swap "$BLOCKS_TO_SWAP"
  --attn_mode torch
  --timestep_sampling sigmoid
  --discrete_flow_shift 1.0
  --max_data_loader_n_workers 2
  # A different seed per run, so that a resumed one doesn't repeat the image order.
  --seed "$(( SEED + DONE_STEPS ))"
  --output_dir "$RUN_OUTPUT"
  --output_name "$TRIGGER_WORD"
  --run_control
  --save_state
  --save_every_n_steps "$SAVE_EVERY_N_STEPS"
  --save_last_n_steps "$SAVE_EVERY_N_STEPS"
)

if [[ -n "$RESUME_STATE" ]]; then
  log "continuing from step ${DONE_STEPS}/${TOTAL_STEPS}: ${RESUME_STATE}"
  # initial_step 0: max_train_steps already excludes the steps that are done.
  TRAIN_CMD+=( --resume "$RESUME_STATE" --initial_step 0 )
fi

if [[ -n "$OPTIMIZER_ARGS" ]]; then
  # shellcheck disable=SC2206
  OPTS=( $OPTIMIZER_ARGS )
  TRAIN_CMD+=( --optimizer_args "${OPTS[@]}" )
fi

# Ctrl+C or a shutdown should pause too, not kill the trainer mid-step.
PAUSE_SIGNAL=0
trap 'PAUSE_SIGNAL=1' INT TERM HUP

# setsid: signals sent to this script's process group don't reach the trainer.
setsid "${TRAIN_CMD[@]}" 9>&- &
TRAINER=$!

# How long saving may take before the trainer is killed. The last periodic
# state is used then.
SAVE_TIMEOUT="${KOTOB_PAUSE_TIMEOUT:-300}"
pausing=0
while kill -0 "$TRAINER" 2>/dev/null; do
  if (( ! pausing )) && { (( PAUSE_SIGNAL )) || should_pause; }; then
    if [[ ! -f "$RUN_DIR/status.json" ]]; then
      log "paused before the first step"
      kill -TERM "$TRAINER" 2>/dev/null || true
      wait "$TRAINER" 2>/dev/null || true
      exit "$EXIT_PAUSED"
    fi
    log "pausing: saving after the current step"
    mkdir -p "$RUN_DIR/commands"
    printf '{"command": "stop", "save": false}\n' > "$RUN_DIR/commands/pause.tmp"
    mv "$RUN_DIR/commands/pause.tmp" "$RUN_DIR/commands/pause.json"
    pausing=1
    deadline=$(( SECONDS + SAVE_TIMEOUT ))
  elif (( pausing && SECONDS > deadline )); then
    log "saving took longer than ${SAVE_TIMEOUT}s, stopping the trainer"
    kill -KILL "$TRAINER" 2>/dev/null || true
  fi
  sleep 1 || true
done

status=0
wait "$TRAINER" || status=$?

TRAINED="${RUN_OUTPUT}/${TRIGGER_WORD}.safetensors"
if [[ ! -f "$TRAINED" ]]; then
  if (( pausing )); then
    log "paused"
    exit "$EXIT_PAUSED"
  fi
  (( status == 0 )) || exit "$status"
  die "training finished but LoRA not found: $TRAINED"
fi

# Copy under another name first: OUTPUT_DIR may be on another disk, and a partial
# file with the final name would be taken for a finished LoRA.
cp "$TRAINED" "${FINAL_LORA}.partial"
mv "${FINAL_LORA}.partial" "$FINAL_LORA"
rm -rf "$CHECKPOINTS"

# LAST stdout line is consumed by lora_training.rs::train_lora.
printf '%s\n' "$FINAL_LORA"
