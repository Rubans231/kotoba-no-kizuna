import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { Framing, StudioState } from '../core/types/studio';
import { upsertStudioState } from './db';
import { genderOf, lookTags } from './gender';

/** What a character looks like, in the two forms the image models want. */
export interface Look {
  /** A sentence, for image prompts. */
  prompt: string;
  /** Danbooru-style tags, for LoRA captions. */
  tags: string;
}

/** Her look as approved or changed by the player, else as she was created. */
export function lookOf(persona: CompanionPersona, state: StudioState | undefined): Look {
  const prompt = state?.designPrompt ?? persona.visualDesignPrompt;
  const tags = state?.designTags ?? persona.visualTags;
  // A look written again may leave out that he is a man; the image models wouldn't guess it.
  return genderOf(persona) === 'male' ? { prompt: /\b1boy\b/.test(prompt) ? prompt : `1boy, male focus, ${prompt}`, tags: lookTags(tags, 'male') } : { prompt, tags };
}

/**
 * An invented token, unlikely to already mean something to the text encoder.
 * The random part makes it unique per design.
 */
export function newTriggerWord(displayName: string): string {
  const name = displayName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'char';
  return `${name}${crypto.randomUUID().replace(/-/g, '').slice(0, 5)}`;
}

export function newStudioState(persona: CompanionPersona): StudioState {
  return {
    characterId: persona.characterId,
    stage: 'design',
    triggerWord: newTriggerWord(persona.displayName),
    designPrompt: null,
    designTags: null,
    baseImagePath: null,
    viewProfilePaths: [],
    trainingSetPaths: [],
    loraPath: null,
    errorMessage: null,
    updatedAt: new Date().toISOString(),
  };
}

export function getStudioState(characterId: string): StudioState | undefined {
  return useBoundStore.getState().studioStates[characterId];
}

export function saveStudioState(state: StudioState): void {
  const next = { ...state, updatedAt: new Date().toISOString() };
  useBoundStore.getState().upsertStudioStateInStore(next);
  void upsertStudioState(next);
}

/**
 * Changes the state as it is now, not as it was when a render started: the
 * player and the queue can both be working on the same character.
 */
export function patchStudioState(characterId: string, patch: Partial<StudioState>): void {
  const current = getStudioState(characterId);
  if (current) saveStudioState({ ...current, ...patch });
}

/** For when the images a LoRA was, or is being, trained from change. */
export function withoutLora(persona: CompanionPersona, state: StudioState): Partial<StudioState> {
  return state.loraPath ? { loraPath: null, triggerWord: newTriggerWord(persona.displayName) } : {};
}

/**
 * The images that show what she looks like, most important first: her
 * design, the front view, then a face and an upper-body picture from the
 * training images. Four is the most the workflow takes.
 */
export function referenceImages(state: StudioState): string[] {
  const firstWith = (framing: Framing) => state.trainingSetPaths.find((image) => image.framing === framing)?.path;
  return [state.baseImagePath, state.viewProfilePaths[0], firstWith('close_up'), firstWith('upper_body')].filter(
    (path): path is string => Boolean(path),
  );
}
