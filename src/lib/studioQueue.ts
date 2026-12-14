import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { StudioState } from '../core/types/studio';
import { hasBuiltInArt } from '../data/companionArt';
import { notify } from './notify';
import { resolvePersona } from './personaResolver';
import { referenceWorkflow, renderImage } from './renderImage';
import { getStudioState, lookOf, newStudioState, patchStudioState, saveStudioState } from './studioState';
import { DESIGN_POSE, missingImages, TRAINING_SET_SIZE, VIEW_POSES } from './trainingSet';

/**
 * Draws whatever doesn't need the player: first designs, and the training
 * images of approved ones. The player's side is studioActions.ts.
 */

function log(level: 'info' | 'success' | 'error', message: string): void {
  useBoundStore.getState().addLog(level, message);
}

const OPEN_STUDIO = { label: 'Open', run: () => useBoundStore.getState().setActiveTab('studio') };

/** The next character with something to draw. New designs go first: the player is waiting for those. */
function nextCharacter(): { persona: CompanionPersona; state: StudioState } | null {
  const { companions, proceduralCharacters } = useBoundStore.getState();
  let withTrainingSet: { persona: CompanionPersona; state: StudioState } | null = null;
  for (const { characterId } of Object.values(companions)) {
    const persona = resolvePersona(characterId, proceduralCharacters);
    if (!persona || hasBuiltInArt(characterId)) continue;
    let state = getStudioState(characterId);
    if (!state) {
      state = newStudioState(persona);
      saveStudioState(state);
    }
    if (state.errorMessage) continue;
    if (state.stage === 'design') return { persona, state };
    if (state.stage === 'training_set') withTrainingSet ??= { persona, state };
  }
  return withTrainingSet;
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
  log('success', `${persona.displayName}: design ready - open the Studio tab to review it`);
  notify({ kind: 'done', title: `${persona.displayName}'s design is ready`, text: 'Have a look, and keep or change it.', action: OPEN_STUDIO });
}

/** Draws one image, so that a new design never waits for a whole set. */
async function drawNextOfSet(persona: CompanionPersona, state: StudioState): Promise<void> {
  const { characterId } = persona;
  const base = state.baseImagePath as string;
  const look = lookOf(persona, state).prompt;
  const viewIndex = state.viewProfilePaths.length;
  const [planned] = missingImages(state.trainingSetPaths);

  if (viewIndex >= VIEW_POSES.length && !planned) {
    patchStudioState(characterId, { stage: 'set_review' });
    log('success', `${persona.displayName}: training images ready - open the Studio tab to review them`);
    notify({ kind: 'done', title: `${persona.displayName}'s training images are ready`, action: OPEN_STUDIO });
    return;
  }

  const drawingView = viewIndex < VIEW_POSES.length;
  const references = drawingView ? [base] : [base, ...state.viewProfilePaths];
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
