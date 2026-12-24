/**
 * Where a character is on the way from text to pictures.
 *  - design:        her first picture is being drawn
 *  - design_review: waiting for the player to approve or change it
 *  - training_set:  front and back views and training images are being drawn
 *  - set_review:    waiting for the player to approve or change those
 *  - ready:         approved; used as references for all her art
 */
export type StudioStage = 'design' | 'design_review' | 'training_set' | 'set_review' | 'ready';

import type { Expression } from './expression';

export type Framing = 'close_up' | 'upper_body' | 'full_body';

export interface TrainingImage {
  path: string;
  framing: Framing;
  /** The pose it was drawn with. Missing on images made before poses were saved. */
  pose?: string;
  /** Without a LoRA: the one image of the face she makes, in a pose of its own. */
  expression?: Expression;
}

export interface StudioState {
  characterId: string;
  stage: StudioStage;
  /** Unique per design, so a LoRA of an earlier design is never mistaken for hers. */
  triggerWord: string;
  /** The player's changes to her look. Null means the persona's own. */
  designPrompt: string | null;
  designTags: string | null;
  baseImagePath: string | null;
  /** Front, then back. */
  viewProfilePaths: string[];
  trainingSetPaths: TrainingImage[];
  loraPath: string | null;
  /** Why the current stage, or LoRA training, stopped. */
  errorMessage: string | null;
  updatedAt: string;
}

/**
 * Her design has been approved: from then on she is drawn from it (sprite,
 * splash, faces), at once, while the training images are still being made.
 */
export function designApproved(state: StudioState | undefined): boolean {
  return state?.stage === 'training_set' || state?.stage === 'set_review' || state?.stage === 'ready';
}

export function needsReview(state: StudioState | undefined): boolean {
  return state?.stage === 'design_review' || state?.stage === 'set_review';
}
