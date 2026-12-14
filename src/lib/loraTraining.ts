import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { LoraPipelineState } from '../core/types/loraPipeline';
import type { AppSettings } from '../core/types/settings';
import { saveSettings, upsertLoraPipelineState } from './db';
import { runTrainingExclusive } from './gpuGate';
import { resolvePersona } from './personaResolver';
import { queueMissingArt } from './artQueue';
import { loraNameFromPath, renderImage } from './renderImage';

/**
 * Experimental, off by default: trains a LoRA for every owned companion whose
 * training images are ready, one at a time. Pausing saves the progress and
 * frees the GPU; see lora_training.rs for how.
 */

function log(level: 'info' | 'success' | 'error', message: string): void {
  useBoundStore.getState().addLog(level, message);
}

function setStatus(status: string | null): void {
  useBoundStore.getState().setLoraTrainingStatus(status);
}

function mayTrain(): boolean {
  const { loraEnabled, loraPaused } = useBoundStore.getState().settings;
  return loraEnabled && !loraPaused;
}

function patchState(characterId: string, patch: Partial<LoraPipelineState>): void {
  const store = useBoundStore.getState();
  const current = store.loraPipelineStates[characterId];
  if (!current) return;
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  store.upsertLoraPipelineStateInStore(next);
  void upsertLoraPipelineState(next);
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

async function changeSettings(patch: Partial<AppSettings>): Promise<void> {
  useBoundStore.getState().patchSettings(patch);
  await saveSettings(patch);
  if (mayTrain()) void processLoraTraining();
  else await stopRunningTraining();
}

export async function setLoraEnabled(loraEnabled: boolean): Promise<void> {
  await changeSettings({ loraEnabled, loraPaused: false });
  // Redraw characters who already have a LoRA.
  if (loraEnabled) queueMissingArt(Object.values(useBoundStore.getState().companions).map((c) => c.characterId));
}
export const pauseLoraTraining = () => changeSettings({ loraPaused: true });
export const resumeLoraTraining = () => changeSettings({ loraPaused: false });

async function stopRunningTraining(): Promise<void> {
  const { activeLoraTraining } = useBoundStore.getState();
  if (!activeLoraTraining) return;
  setStatus('LoRA saving');
  await invoke('pause_lora_training', { characterId: activeLoraTraining });
}

// ---------------------------------------------------------------------------
// Training one character
// ---------------------------------------------------------------------------

const GPU_POLL_MS = 15_000;
const PAUSE_POLL_MS = 1_000;
const PROGRESS_LOG_PERCENT = 5;

interface GpuStatus {
  freeMb: number;
  neededMb: number;
}

/** How much GPU memory is short, or null when there's room to train. */
async function gpuShortage(): Promise<GpuStatus | null> {
  const gpu = await invoke<GpuStatus | null>('training_gpu_status');
  return gpu && gpu.freeMb < gpu.neededMb ? gpu : null;
}

/**
 * Training needs most of the GPU, which the model server usually occupies.
 * Wait for room rather than fail - it can take the user a while to notice.
 * Returns early when training is paused or turned off.
 */
async function waitForGpuMemory(persona: CompanionPersona): Promise<void> {
  let shortage = await gpuShortage();
  if (!shortage) return;
  log(
    'error',
    `${persona.displayName}: LoRA training is waiting for GPU memory (${shortage.freeMb} MB free, ${shortage.neededMb} MB needed). ` +
      'Stop the model server, or restart it on the CPU, and training starts by itself.',
  );
  setStatus('LoRA waiting for GPU');
  while (shortage && mayTrain()) {
    for (let waited = 0; waited < GPU_POLL_MS && mayTrain(); waited += PAUSE_POLL_MS) {
      await new Promise((resolve) => setTimeout(resolve, PAUSE_POLL_MS));
    }
    shortage = await gpuShortage();
  }
  setStatus(null);
}

interface TrainingProgress {
  step: number;
  total: number;
  remaining: string;
}

/**
 * Runs the trainer, reporting progress on the Log button and every few percent
 * in the log. Null if it was paused; the next call continues where it stopped.
 */
async function train(persona: CompanionPersona, triggerWord: string): Promise<string | null> {
  let nextLogAt = 0;
  setStatus('LoRA loading');
  const unlisten = await listen<TrainingProgress>('lora-training-progress', ({ payload: { step, total, remaining } }) => {
    if (!mayTrain()) {
      // Paused in the moment between starting the trainer and it being able to notice.
      void stopRunningTraining();
      return;
    }
    const percent = total > 0 ? Math.floor((step / total) * 100) : 0;
    setStatus(`LoRA ${percent}%`);
    if (step === 0 || percent < nextLogAt) return;
    nextLogAt = percent - (percent % PROGRESS_LOG_PERCENT) + PROGRESS_LOG_PERCENT;
    log('info', `${persona.displayName}: LoRA training ${percent}% (step ${step}/${total}, ${remaining} left)`);
  });
  try {
    return await invoke<string | null>('train_character_lora', {
      characterId: persona.characterId,
      characterName: persona.characterId,
      triggerWord,
    });
  } finally {
    unlisten();
    setStatus(null);
  }
}

/** Returns the LoRA's path, or null when paused. */
async function trainCharacter(persona: CompanionPersona, state: LoraPipelineState): Promise<string | null> {
  // Restored from a backup, or left by an earlier run.
  const existing = await invoke<string | null>('find_trained_lora', { triggerWord: state.triggerWord });
  if (existing) {
    log('success', `${persona.displayName}: using the trained LoRA found at ${existing}`);
    return existing;
  }
  await invoke('lora_training_preflight');
  await invoke('assemble_lora_dataset', {
    images: state.trainingSetPaths.map((t): [string, string] => [t.path, t.framing]),
    triggerWord: state.triggerWord,
    visualTags: persona.visualTags,
    // Train against the Aesthetic checkpoint, whose training data had quality
    // tags stripped - so omit them here (Base would need true).
    useQualityTags: false,
    characterId: persona.characterId,
  });

  // Wait with art still running, then check again with it paused: an art
  // job may have loaded its models into the freed memory in the meantime.
  // Held exclusively so image jobs sit out the whole run.
  while (mayTrain()) {
    await waitForGpuMemory(persona);
    const result = await runTrainingExclusive(async () => {
      if (!mayTrain() || (await gpuShortage())) return null;
      log('info', `${persona.displayName}: training LoRA (this takes hours; you can pause it or close the app)...`);
      return { loraPath: await train(persona, state.triggerWord) };
    });
    if (result) return result.loraPath;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Checking the result
// ---------------------------------------------------------------------------

const LORA_TEST_WEIGHT = 0.8;

/**
 * The strongest possible prompt for a trained character LoRA: it mirrors
 * the dataset's own captions (locked trigger segment + physical traits +
 * close-up framing), so every token the LoRA was trained on is present.
 * Style tokens (artist names, "sketch", "pale colors", ...) deliberately
 * don't belong here - they fight the LoRA and override the character.
 */
export function buildLoraTestPrompt(triggerWord: string, visualTags: string): string {
  return `${triggerWord}, 1girl, solo, ${visualTags}, close-up, face focus, looking at viewer, simple background`;
}

/**
 * Post-training sanity check: generate one image with ONLY the freshly
 * trained LoRA (no IPAdapter references; the backend replaces the
 * workflow's LoRA list with exactly this one). If this image doesn't look
 * like the character, the training itself is the problem, not any
 * downstream workflow or prompt.
 */
async function renderTestImage(persona: CompanionPersona, triggerWord: string, loraPath: string): Promise<void> {
  const loraName = loraNameFromPath(loraPath);
  const prompt = buildLoraTestPrompt(triggerWord, persona.visualTags);
  log('info', `${persona.displayName}: generating LoRA verification image (${loraName} @ ${LORA_TEST_WEIGHT})...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'lora_test',
    kind: 't2i_base',
    prompt,
    lora: { name: loraName, weight: LORA_TEST_WEIGHT },
  });
  log('success', `${persona.displayName}: LoRA verification image ready - ${path}`);
  log(
    'info',
    `${persona.displayName}: to check manually in ComfyUI, use positive "${prompt}" with only the ${loraName} LoRA active (0.7-0.8 strength, no other LoRAs, no style tokens)`,
  );
}

// ---------------------------------------------------------------------------
// Queue
// ---------------------------------------------------------------------------

function nextToTrain(): { persona: CompanionPersona; state: LoraPipelineState } | null {
  if (!mayTrain()) return null;
  const { companions, proceduralCharacters, loraPipelineStates } = useBoundStore.getState();
  for (const { characterId } of Object.values(companions)) {
    const state = loraPipelineStates[characterId];
    const persona = resolvePersona(characterId, proceduralCharacters);
    if (persona && state?.stage === 'training' && !state.loraPath && !state.errorMessage) return { persona, state };
  }
  return null;
}

let working = false;

/**
 * Trains whatever is ready. Safe to call at any time: it does nothing while
 * already running, and looks for new work after each character. A failed
 * character is skipped until the app restarts.
 */
export async function processLoraTraining(): Promise<void> {
  if (working) return;
  working = true;
  const { setActiveLoraTraining } = useBoundStore.getState();
  try {
    for (let next = nextToTrain(); next; next = nextToTrain()) {
      const { persona, state } = next;
      setActiveLoraTraining(persona.characterId);
      try {
        const loraPath = await trainCharacter(persona, state);
        if (!loraPath) {
          log('info', `${persona.displayName}: LoRA training paused, progress saved`);
          continue;
        }
        patchState(persona.characterId, { loraPath, stage: 'complete' });
        log('success', `${persona.displayName}: LoRA training complete - ${loraPath}`);
        await renderTestImage(persona, state.triggerWord, loraPath);
        queueMissingArt(persona.characterId);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log('error', `${persona.displayName}: LoRA training failed - ${message}`);
        patchState(persona.characterId, { errorMessage: message });
      }
    }
  } finally {
    setActiveLoraTraining(null);
    setStatus(null);
    working = false;
  }
}

/**
 * The saved states as they should be at app start. Errors are cleared, so that
 * whatever failed is tried once more. Characters whose LoRA file is gone (e.g.
 * after reinstalling ComfyUI) go back to the training stage. Their training
 * images are kept, so only the training itself is repeated.
 */
export async function statesAtStart(states: LoraPipelineState[]): Promise<LoraPipelineState[]> {
  return Promise.all(
    states.map(async (saved) => {
      const state = { ...saved, errorMessage: null };
      if (!state.loraPath || (await invoke<boolean>('lora_file_exists', { path: state.loraPath }))) return state;
      log('error', `${state.characterId}: trained LoRA not found at ${state.loraPath}`);
      return { ...state, stage: 'training', loraPath: null };
    }),
  );
}
