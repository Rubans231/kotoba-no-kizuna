import { genderNote } from './gender';
import { queueMissingArt } from './artQueue';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { StudioState } from '../core/types/studio';
import { hasBuiltInArt } from '../data/companionArt';
import { markArtOutdated } from './characterArt';
import { notify } from './notify';
import { resolvePersona } from './personaResolver';
import { referenceWorkflow, renderImage } from './renderImage';
import { getStudioState, lookOf, newStudioState, patchStudioState, saveStudioState } from './studioState';
import { DESIGN_POSE, missingImages, TRAINING_SET_SIZE, VIEW_POSES } from './trainingSet';
import { EMOTIONS, missingEmotions, referenceStrengthFor, withAngle, writePoses } from './emotionSet';
import { EXPRESSION_TAGS } from '../core/types/expression';
import { asset, recordAsset } from './generation/assets';

/**
 * Draws whatever doesn't need the player: first designs, and the training
 * images of approved ones. The player's side is studioActions.ts.
 */

function log(level: 'info' | 'success' | 'error', message: string): void {
  useBoundStore.getState().addLog(level, message);
}

const OPEN_STUDIO = { label: 'Open', run: () => useBoundStore.getState().setActiveTab('studio') };

interface Drawing {
  persona: CompanionPersona;
  state: StudioState;
}

/** Whom the player put first. */
let preferred: string | null = null;

/** The characters with something to draw, in order: who the player put first, then new designs (they wait for those), then sets. */
export function studioWork(): Drawing[] {
  const { companions, proceduralCharacters } = useBoundStore.getState();
  const work: Drawing[] = [];
  for (const characterId of new Set(Object.values(companions).map((c) => c.characterId))) {
    const persona = resolvePersona(characterId, proceduralCharacters);
    if (!persona || hasBuiltInArt(characterId)) continue;
    const state = getStudioState(characterId) ?? newStudioState(persona);
    if (!state.errorMessage && (state.stage === 'design' || state.stage === 'training_set')) work.push({ persona, state });
  }
  const place = ({ persona, state }: Drawing) => (persona.characterId === preferred ? 0 : state.stage === 'design' ? 1 : 2);
  return work.sort((a, b) => place(a) - place(b));
}

/** This character next, after the image in hand. */
export function drawCharacterFirst(characterId: string): void {
  preferred = characterId;
}

function nextCharacter(): Drawing | null {
  const [next] = studioWork();
  if (!next) return null;
  if (!getStudioState(next.persona.characterId)) saveStudioState(next.state);
  return next;
}

async function drawDesign(persona: CompanionPersona, state: StudioState): Promise<void> {
  log('info', `${persona.displayName}: drawing her design...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'design',
    kind: 't2i_base',
    prompt: `${lookOf(persona, state).prompt}, ${DESIGN_POSE}`,
  });
  patchStudioState(persona.characterId, { baseImagePath: path, stage: 'design_review' });
  if (useBoundStore.getState().settings.autoStudio) {
    log('info', `${persona.displayName}: design approved automatically`);
    patchStudioState(persona.characterId, { stage: 'training_set' });
    markArtOutdated(persona.characterId);
    queueMissingArt(persona.characterId, { urgent: true });
    return;
  }
  log('success', `${persona.displayName}: design ready - open the Studio tab to review it`);
  notify({ kind: 'done', title: `${persona.displayName}'s design is ready`, text: 'Have a look, and keep or change it.', action: OPEN_STUDIO });
}

/** No review: the set goes straight to being used. Loaded late, as studioActions needs this file. */
async function approveAutomatically(persona: CompanionPersona, what: string): Promise<void> {
  const { approveSet } = await import('./studioActions');
  patchStudioState(persona.characterId, { stage: 'set_review' });
  approveSet(persona.characterId);
  log('success', `${persona.displayName}: ${what} approved automatically`);
}

const posesKey = (characterId: string) => `emotionposes:${characterId}`;

/** Draws the chat sprite of one emotion, in a pose that goes with it. Without a LoRA these are all there is: nothing is trained, so no training images. */
async function drawNextEmotion(persona: CompanionPersona, state: StudioState): Promise<void> {
  const { characterId } = persona;
  const base = state.baseImagePath as string;
  const [emotion] = missingEmotions(state.trainingSetPaths);
  if (!emotion) {
    if (useBoundStore.getState().settings.autoStudio) return approveAutomatically(persona, 'the chat sprites');
    patchStudioState(characterId, { stage: 'set_review' });
    log('success', `${persona.displayName}: the chat sprites are ready - open the Studio tab to review them`);
    notify({ kind: 'done', title: `${persona.displayName}'s chat sprites are ready`, text: 'Have a look, and keep or change them.', action: OPEN_STUDIO });
    return;
  }
  const look = lookOf(persona, state).prompt;
  // Poses written for her once, from her look: the same set for the redraws too.
  let poses = asset(posesKey(characterId)) ? (JSON.parse(asset(posesKey(characterId)) as string) as Record<string, string>) : null;
  if (!poses) {
    poses = await writePoses(persona.displayName, look, persona.personality + genderNote(persona));
    await recordAsset(posesKey(characterId), JSON.stringify(poses));
  }
  log('info', `${persona.displayName}: drawing ${emotion} (${state.trainingSetPaths.length + 1}/${EMOTIONS.length})...`);
  const pose = `${withAngle(emotion, poses[emotion])}, ${EXPRESSION_TAGS[emotion]}, upper body, simple white background`;
  const path = await renderImage({
    characterId,
    purpose: 'training',
    background: true,
    kind: 'single_ipa',
    prompt: `${look}, ${pose}`,
    references: [base],
    referenceStrength: referenceStrengthFor(pose),
    cutout: true,
  });
  const now = getStudioState(characterId);
  if (!now || now.baseImagePath !== base) return;
  patchStudioState(characterId, { trainingSetPaths: [...now.trainingSetPaths, { path, framing: 'upper_body', pose, expression: emotion }] });
}

/** Draws one image, so that a new design never waits for a whole set. */
async function drawNextOfSet(persona: CompanionPersona, state: StudioState): Promise<void> {
  if (!useBoundStore.getState().settings.loraEnabled) return drawNextEmotion(persona, state);
  const { characterId } = persona;
  const base = state.baseImagePath as string;
  const look = lookOf(persona, state).prompt;
  const viewIndex = state.viewProfilePaths.length;
  const [planned] = missingImages(state.trainingSetPaths);

  if (viewIndex >= VIEW_POSES.length && !planned) {
    if (useBoundStore.getState().settings.autoStudio) return approveAutomatically(persona, 'her training images');
    patchStudioState(characterId, { stage: 'set_review' });
    log('success', `${persona.displayName}: training images ready - open the Studio tab to review them`);
    notify({ kind: 'done', title: `${persona.displayName}'s training images are ready`, action: OPEN_STUDIO });
    return;
  }

  const drawingView = viewIndex < VIEW_POSES.length;
  // One reference, weakly: three of the same pose made every image the same.
  const references = [base];
  log(
    'info',
    drawingView
      ? `${persona.displayName}: drawing view ${viewIndex + 1}/${VIEW_POSES.length}...`
      : `${persona.displayName}: drawing training image ${state.trainingSetPaths.length + 1}/${TRAINING_SET_SIZE}...`,
  );
  const path = await renderImage({
    characterId,
    purpose: drawingView ? 'view' : 'training',
    background: true,
    kind: referenceWorkflow(references),
    prompt: `${look}, ${drawingView ? VIEW_POSES[viewIndex] : planned.pose}`,
    references,
    referenceStrength: drawingView ? undefined : referenceStrengthFor(planned.pose),
  });

  // The player may have started over, or stopped the set, in the meantime.
  // The image is in the archive either way.
  const now = getStudioState(characterId);
  if (!now || now.baseImagePath !== base) return;
  if (drawingView) patchStudioState(characterId, { viewProfilePaths: [...now.viewProfilePaths, path] });
  else patchStudioState(characterId, { trainingSetPaths: [...now.trainingSetPaths, { path, ...planned }] });
}

let working = false;

/**
 * Safe to call at any time, e.g. after a pull or an approval: it does nothing
 * while already running, and looks for new work after every image. A failure
 * is recorded on the character, who is then skipped until it is retried.
 */
export async function processStudio(): Promise<void> {
  if (working) return;
  working = true;
  try {
    for (let next = nextCharacter(); next; next = nextCharacter()) {
      const { persona, state } = next;
      try {
        if (state.stage === 'design') await drawDesign(persona, state);
        else await drawNextOfSet(persona, state);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log('error', `${persona.displayName}: FAILED - ${message}`);
        notify({ id: 'studio-error', kind: 'error', title: `Drawing ${persona.displayName} failed`, text: message, action: OPEN_STUDIO });
        patchStudioState(persona.characterId, { errorMessage: message });
      }
    }
  } finally {
    working = false;
  }
}
