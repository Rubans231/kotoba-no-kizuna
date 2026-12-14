import type { Framing, TrainingImage } from '../core/types/studio';

/** How many images are drawn for a full set. */
export const TRAINING_SET_SIZE = 24;
/** The player may approve fewer, down to this many. */
export const MIN_TRAINING_IMAGES = 4;

export const DESIGN_POSE =
  'solo, A-pose, arms slightly raised, standing straight, blank white background, full body, neutral expression';
export const VIEW_POSES = [
  'front view, standing, full body, simple background',
  'back view, standing, full body, simple background, from behind',
];

const POSES: Record<Framing, string[]> = {
  close_up: [
    'close-up, face focus, looking at viewer, neutral expression',
    'close-up, face focus, smiling, looking at viewer',
    'close-up, face focus, looking away, soft expression',
    'close-up, face focus, three-quarter view, looking at viewer',
  ],
  upper_body: [
    'upper body, standing, looking at viewer, arms at sides',
    'upper body, standing, arms crossed, confident pose',
    'upper body, side view, looking away',
    'upper body, three-quarter view, gentle pose',
  ],
  full_body: ['full body, standing, looking at viewer', 'full body, dynamic pose, action stance'],
};

export interface PlannedImage {
  framing: Framing;
  pose: string;
}

/** ~40% close-up / ~40% upper-body / ~20% full-body, per documented recommended composition. */
export function buildTrainingSetPlan(targetCount: number): PlannedImage[] {
  const closeUps = Math.round(targetCount * 0.4);
  const upperBodies = Math.round(targetCount * 0.4);
  const counts: Record<Framing, number> = {
    close_up: closeUps,
    upper_body: upperBodies,
    full_body: Math.max(0, targetCount - closeUps - upperBodies),
  };
  return (Object.keys(counts) as Framing[]).flatMap((framing) =>
    Array.from({ length: counts[framing] }, (_, i) => ({ framing, pose: POSES[framing][i % POSES[framing].length] })),
  );
}

/** What is left to draw for a full set, so that discarded images are replaced like for like. */
export function missingImages(existing: TrainingImage[]): PlannedImage[] {
  const plan = buildTrainingSetPlan(TRAINING_SET_SIZE);
  for (const image of existing) {
    const samePose = plan.findIndex((p) => p.framing === image.framing && p.pose === image.pose);
    const match = samePose >= 0 ? samePose : plan.findIndex((p) => p.framing === image.framing);
    if (match >= 0) plan.splice(match, 1);
  }
  return plan;
}

export function poseOf(image: TrainingImage): string {
  return image.pose ?? POSES[image.framing][0];
}
