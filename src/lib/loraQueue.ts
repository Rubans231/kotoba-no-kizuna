import { useBoundStore } from '../store/useBoundStore';
import { resolvePersona } from './personaResolver';
import { runLoraPipelineForCharacter } from './loraPipeline';
import { upsertLoraPipelineState } from './db';
import { queueMissingArt } from './artQueue';
import { processLoraTraining } from './loraTraining';
import type { LoraPipelineState } from '../core/types/loraPipeline';

let isProcessing = false;

/**
 * Whoever the player owns right now (curated starter + any gacha/random
 * pulls) and has no finished set of reference images yet.
 */
function getCharactersNeedingImages(): string[] {
  const { companions, proceduralCharacters, loraPipelineStates } = useBoundStore.getState();

  const accessibleCharacterIds = new Set<string>();
  for (const instance of Object.values(companions)) {
    accessibleCharacterIds.add(instance.characterId);
  }

  const needsLora: string[] = [];
  for (const characterId of accessibleCharacterIds) {
    const persona = resolvePersona(characterId, proceduralCharacters);
    if (!persona) continue; // shouldn't happen, but don't crash the queue over it
    const existing = loraPipelineStates[characterId];
    if (existing?.stage === 'complete' || existing?.stage === 'training') continue;
    needsLora.push(characterId);
  }
  return needsLora;
}

/**
 * Draws missing reference images sequentially - one character at a
 * time, not in parallel, since they'd otherwise fight over the same GPU.
 * Safe to call repeatedly (e.g. on every app start); it's a no-op if
 * already running, and skips anyone already complete. A failure on one
 * character (e.g. ComfyUI unreachable) is recorded and the queue moves on
 * to the next character rather than getting stuck.
 */
export async function processReferenceImages(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;

  const upsertLoraPipelineStateInStore = useBoundStore.getState().upsertLoraPipelineStateInStore;

  try {
    const queue = getCharactersNeedingImages();
    if (queue.length === 0) {
      useBoundStore.getState().addLog('info', 'Reference images: all caught up');
      return;
    }
    useBoundStore.getState().addLog('info', `Reference images: ${queue.length} character(s) to draw`);

    for (const characterId of queue) {
      const persona = resolvePersona(characterId, useBoundStore.getState().proceduralCharacters);
      if (!persona) continue;

      const existingState = useBoundStore.getState().loraPipelineStates[characterId] ?? null;

      const persist = (state: LoraPipelineState) => {
        upsertLoraPipelineStateInStore(state);
        void upsertLoraPipelineState(state);
      };

      try {
        await runLoraPipelineForCharacter(persona, existingState, persist);
        // Redo any sprite/splash art that was made without references.
        queueMissingArt(characterId);
        void processLoraTraining();
      } catch {
        // Already recorded in state via the pipeline's own catch block
        // (stage: 'failed', errorMessage set) - just move on to the next
        // character rather than aborting the whole queue.
      }
    }
  } finally {
    isProcessing = false;
  }
}
