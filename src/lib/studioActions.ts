import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { CharacterImageKind } from '../core/types/characterImage';
import type { StudioState } from '../core/types/studio';
import { queueMissingArt } from './artQueue';
import { generateSprite, markArtOutdated } from './characterArt';
import { requestGeneration } from './generation/queue';
import { inventLook, reviseLook } from './characterLook';
import { processLoraTraining } from './loraTraining';
import { resolvePersona } from './personaResolver';
import { referenceWorkflow, renderImage } from './renderImage';
import { getStudioState, lookOf, newTriggerWord, patchStudioState, withoutLora } from './studioState';
import { processStudio } from './studioQueue';
import { MIN_EMOTIONS } from './emotionSet';
import { DESIGN_POSE, MIN_TRAINING_IMAGES, poseOf, VIEW_POSES } from './trainingSet';

/** What the player does to a character in the Studio tab. */

export interface ImageEdit {
  /** What to change, in the player's words. May be empty. */
  instructions: string;
  /** PNG of the image's size, white where it should be redrawn. Null redraws all of it. */
  mask: Uint8Array | null;
}

function load(characterId: string): { persona: CompanionPersona; state: StudioState } {
  const persona = resolvePersona(characterId, useBoundStore.getState().proceduralCharacters);
  const state = getStudioState(characterId);
  if (!persona || !state) throw new Error(`Unknown character ${characterId}`);
  return { persona, state };
}

/** Runs a change in the background, showing it and any error under `key` (a character ID or image path). */
async function runJob(key: string, label: string, job: () => Promise<void>): Promise<void> {
  const { setStudioJob, addLog, studioJobs } = useBoundStore.getState();
  if (studioJobs[key]?.label) return; // already working on it
  setStudioJob(key, { label, error: null });
  try {
    await job();
    setStudioJob(key, null);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    addLog('error', `Studio: ${message}`);
    setStudioJob(key, { label: null, error: message });
  }
}

async function redraw(args: {
  persona: CompanionPersona;
  purpose: CharacterImageKind;
  image: string;
  edit: ImageEdit;
  look: string;
  pose: string;
  references: string[];
}): Promise<string> {
  const { persona, purpose, image, edit, references } = args;
  const prompt = [edit.instructions.trim(), args.look, args.pose].filter(Boolean).join(', ');
  return edit.mask
    ? renderImage({
        characterId: persona.characterId,
        purpose,
        kind: 'inpaint',
        prompt,
        editedImage: { path: image, mask: edit.mask },
      })
    : renderImage({ characterId: persona.characterId, purpose, kind: referenceWorkflow(references), prompt, references });
}

// ---------------------------------------------------------------------------
// The design
// ---------------------------------------------------------------------------

/**
 * Starts her over with a new picture: of the same description, or of a newly
 * invented one. Her images stay in the archive.
 */
export function rollDesign(characterId: string, options: { newLook: boolean }): Promise<void> {
  return runJob(characterId, options.newLook ? 'Inventing a new look' : 'Starting over', async () => {
    assertNotTraining(characterId);
    const { persona, state } = load(characterId);
    const look = options.newLook ? await inventLook(persona, lookOf(persona, state)) : lookOf(persona, state);
    patchStudioState(characterId, {
      stage: 'design',
      designPrompt: look.prompt,
      designTags: look.tags,
      baseImagePath: null,
      viewProfilePaths: [],
      trainingSetPaths: [],
      loraPath: null,
      triggerWord: newTriggerWord(persona.displayName),
      errorMessage: null,
    });
    void processStudio();
  });
}

/** Changes the picture, and her description with it, so that later images match. */
export function editDesign(characterId: string, edit: ImageEdit): Promise<void> {
  return runJob(characterId, 'Redrawing', async () => {
    const { persona, state } = load(characterId);
    const image = state.baseImagePath;
    if (state.stage !== 'design_review' || !image) return;
    const change = edit.instructions.trim();
    const look = change ? await reviseLook(lookOf(persona, state), change) : lookOf(persona, state);
    const path = await redraw({
      persona,
      purpose: 'design',
      image,
      edit,
      look: look.prompt,
      pose: DESIGN_POSE,
      references: [image],
    });
    patchStudioState(characterId, { baseImagePath: path, designPrompt: look.prompt, designTags: look.tags });
  });
}

export function approveDesign(characterId: string): void {
  patchStudioState(characterId, { stage: 'training_set', errorMessage: null });
  // What there is shows an earlier design.
  markArtOutdated(characterId);
  // She can be used at once: her sprite and splash from the design, first in line.
  queueMissingArt(characterId, { urgent: true });
  void processStudio();
}

// ---------------------------------------------------------------------------
// The chat sprites, and with a LoRA the training images
// ---------------------------------------------------------------------------

/** Where the work on her chat sprite is shown. */
export const spriteJob = (characterId: string) => `${characterId}:sprite`;

/** Draws her chat sprite again, with a change in the player's words if there is one. Her faces are drawn over the new one. */
export function redrawSprite(characterId: string, change = ''): Promise<void> {
  return runJob(spriteJob(characterId), 'Redrawing', async () => {
    await generateSprite(load(characterId).persona, change);
    requestGeneration();
  });
}

/** Redraws one view or training image and puts the result in its place. */
export function editSetImage(characterId: string, path: string, edit: ImageEdit): Promise<void> {
  return runJob(path, 'Redrawing', async () => {
    const { persona, state } = load(characterId);
    const base = state.baseImagePath;
    const viewIndex = state.viewProfilePaths.indexOf(path);
    const image = state.trainingSetPaths.find((i) => i.path === path);
    if (!base || (viewIndex < 0 && !image)) return;

    const replacement = await redraw({
      persona,
      purpose: image ? 'training' : 'view',
      image: path,
      edit,
      look: lookOf(persona, state).prompt,
      pose: image ? poseOf(image) : VIEW_POSES[viewIndex],
      references: image ? [base, ...state.viewProfilePaths] : [base],
    });
    const now = load(characterId).state;
    patchStudioState(characterId, {
      viewProfilePaths: now.viewProfilePaths.map((p) => (p === path ? replacement : p)),
      trainingSetPaths: now.trainingSetPaths.map((i) => (i.path === path ? { ...i, path: replacement } : i)),
      ...withoutLora(persona, now),
    });
  });
}

export function discardSetImages(characterId: string, paths: string[]): void {
  const { persona, state } = load(characterId);
  patchStudioState(characterId, {
    trainingSetPaths: state.trainingSetPaths.filter((image) => !paths.includes(image.path)),
    ...withoutLora(persona, state),
  });
}

/** Draws replacements for discarded images. */
export function fillSet(characterId: string): void {
  const { persona, state } = load(characterId);
  patchStudioState(characterId, { stage: 'training_set', errorMessage: null, ...withoutLora(persona, state) });
  void processStudio();
}

/** Reviews what has been drawn so far instead of waiting for a full set. */
export function stopDrawingSet(characterId: string): void {
  patchStudioState(characterId, { stage: 'set_review', errorMessage: null });
}

export function approveSet(characterId: string): void {
  const { state } = load(characterId);
  const minimum = useBoundStore.getState().settings.loraEnabled ? MIN_TRAINING_IMAGES : MIN_EMOTIONS;
  if (state.trainingSetPaths.length < minimum) return;
  patchStudioState(characterId, { stage: 'ready', errorMessage: null });
  // With a LoRA these images change how she is drawn. Without, her sprite was just approved: it stays.
  if (useBoundStore.getState().settings.loraEnabled) markArtOutdated(characterId);
  queueMissingArt(characterId, { urgent: true });
  void processLoraTraining();
}

/** Goes back to changing the chat sprites (or training images) of a finished character. */
export function reopenSet(characterId: string): Promise<void> {
  return runJob(characterId, 'Opening', async () => {
    assertNotTraining(characterId);
    patchStudioState(characterId, { stage: 'set_review', errorMessage: null });
  });
}

/** Tries again after a failure. */
export function retryStudio(characterId: string): void {
  patchStudioState(characterId, { errorMessage: null });
  void processStudio();
  void processLoraTraining();
}

function assertNotTraining(characterId: string): void {
  if (useBoundStore.getState().activeLoraTraining === characterId) {
    throw new Error('Her LoRA is being trained from these images. Pause the training first.');
  }
}

/** Opens a character in the Studio tab. */
export function openStudio(characterId: string): void {
  const { setStudioCharacterId, setActiveTab } = useBoundStore.getState();
  setStudioCharacterId(characterId);
  setActiveTab('studio');
}
