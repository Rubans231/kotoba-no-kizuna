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

/**
 * Different in what the body does, where the camera is and what the face says,
 * so that a set is not one picture many times. The reference decides who she
 * is; these decide the rest (src/lib/studioQueue.ts draws them with it weak).
 */
const POSES: Record<Framing, string[]> = {
  close_up: [
    'close-up, face focus, looking at viewer, neutral expression',
    'close-up, face focus, smiling, looking at viewer, head tilted',
    'close-up, face focus, looking away, soft expression, profile',
    'close-up, face focus, three-quarter view, looking at viewer, slight smile',
    'close-up, face focus, laughing, eyes closed, hand near mouth',
    'close-up, face focus, from below, looking down at viewer, confident',
    'close-up, face focus, from above, looking up at viewer, wide eyes',
    'close-up, face focus, side view, wind in hair, calm',
  ],
  upper_body: [
    'upper body, standing, looking at viewer, arms at sides',
    'upper body, arms crossed, confident pose, smirk',
    'upper body, side view, looking away, hand in hair',
    'upper body, three-quarter view, hands clasped in front, gentle smile',
    'upper body, leaning forward, hands on knees, cheerful, looking at viewer',
    'upper body, hand raised, waving, open mouth, smiling',
    'upper body, from behind, looking back over shoulder',
    'upper body, hands behind back, head tilted, playful',
    'upper body, side view, profile, hand on chin, thinking, looking up',
    'upper body, from above, three-quarter view, looking up at viewer',
    'upper body, covering mouth with hand, giggling',
  ],
  full_body: [
    'full body, standing, looking at viewer, weight on one leg',
    'full body, dynamic pose, action stance, mid-step',
    'full body, sitting, legs together, relaxed, looking at viewer',
    'full body, walking away, looking back at viewer',
    'full body, jumping, arms up, cheerful',
    'full body, kneeling, hands on lap, soft smile',
    'full body, stretching arms above head, eyes closed',
    'full body, side view, profile, walking, looking ahead',
    'full body, from behind, back view, looking back over shoulder',
    'full body, three-quarter view, from below, hand on hip',
  ],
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
