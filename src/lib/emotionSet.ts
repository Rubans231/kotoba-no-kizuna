import { EXPRESSIONS } from '../core/types/expression';
import type { Expression } from '../core/types/expression';
import type { TrainingImage } from '../core/types/studio';
import { askModel } from './harness/model';
import { parseModelJson } from './modelJson';

/**
 * Without a LoRA, a character is drawn once for each face she makes, and in
 * a pose that goes with it: not the same pose with another face. The neutral
 * one is her design itself.
 */
export const EMOTIONS: Expression[] = EXPRESSIONS.filter((e) => e !== 'neutral');

/** When the model can't write poses for her: poses that fit any character. */
export const GENERIC_POSES: Record<Expression, string> = {
  neutral: 'standing relaxed, hands together in front, looking at viewer',
  happy: 'cheerful, leaning forward a little, one hand raised in a wave, big smile',
  sad: 'head bowed, shoulders slumped, hugging her own arm, looking down',
  surprised: 'startled, leaning back, both hands raised, whatever she holds slipping from her fingers',
  thinking: 'one hand at her chin, head tilted, looking up and to the side',
  embarrassed: 'turning away, fidgeting with her hands, whatever she holds slipping from her hand, blushing',
  annoyed: 'arms crossed, pouting, head turned away, glancing sideways',
};

/**
 * Where the camera is for each emotion, so that not everyone faces the viewer:
 * chosen to fit the feeling (she turns away when embarrassed, looks aside when annoyed).
 */
export const ANGLES: Record<Expression, string> = {
  neutral: 'front view',
  happy: 'three-quarter view, from slightly below',
  sad: 'side view, profile',
  surprised: 'front view, from below, dynamic angle',
  thinking: 'three-quarter view, from the side, looking up',
  embarrassed: 'from behind, looking back over shoulder',
  annoyed: 'side view, three-quarter profile, looking away',
};

export type View = 'front' | 'three_quarter' | 'side' | 'back';

const ANGLE_WORDS = /\b(from behind|back view|from the back|looking back|side view|profile|three-quarter|from above|from below|from the side|over shoulder|dutch angle)\b/i;

/** Whether a pose already says where the camera is. */
export const hasAngle = (pose: string): boolean => ANGLE_WORDS.test(pose);

/** The pose with its angle: the one it names, or the one that fits the emotion. */
export function withAngle(emotion: Expression, pose: string): string {
  return hasAngle(pose) ? pose : `${ANGLES[emotion]}, ${pose}`;
}

export function viewOf(pose: string): View {
  if (/\b(from behind|back view|from the back|over shoulder|looking back|walking away)\b/i.test(pose)) return 'back';
  if (/\b(side view|profile|from the side)\b/i.test(pose)) return 'side';
  if (/\b(three-quarter|from above|from below|dutch angle)\b/i.test(pose)) return 'three_quarter';
  return 'front';
}

/**
 * How strongly her design decides the picture. The design faces the viewer, so
 * a strong reference pulls every picture to face the viewer too: the further
 * the camera turns, the weaker it must be.
 */
export function referenceStrengthFor(pose: string): number {
  return { front: 0.55, three_quarter: 0.45, side: 0.38, back: 0.32 }[viewOf(pose)];
}

/** The emotions still to draw, for the ones drawn. */
export function missingEmotions(drawn: TrainingImage[]): Expression[] {
  const have = new Set(drawn.map((image) => image.expression));
  return EMOTIONS.filter((emotion) => !have.has(emotion));
}

export function posesPrompt(name: string, look: string, persona: string): string {
  return `You direct the poses of a character for a visual novel. She is ${name}. Her look: ${look}. ${persona}

For each of these faces she makes, write the POSE for one picture of her: ${EMOTIONS.join(', ')}. Include where the camera is, and make the angles differ: some from the front, some three-quarter, some from the side, one from behind as she looks back over her shoulder, and some from above or below, whichever suits the feeling. Describe the body, the hands and what she does with the things she carries or wears, as a few short lowercase tags separated by commas, at most 25 words. The pose must show the feeling and be clearly different from the others: for example a character who holds a book might let it slip from her hand when embarrassed, or hug it to her chest when sad; one who is annoyed might pout and look away with her arms crossed. Do not describe the face (no smile, blush or tears), only the body and props. Use only what her look gives her to hold.

Answer with ONLY a JSON object with these keys: ${EMOTIONS.map((e) => `"${e}"`).join(', ')}. Each value is a string.`;
}

/** The poses from the model's answer, with the generic ones for what is missing or is not text. */
export function parsePoses(answer: string): Record<Expression, string> {
  let found: Record<string, unknown> = {};
  try {
    found = parseModelJson<Record<string, unknown>>(answer);
  } catch {
    // Generic poses then.
  }
  const poses = { ...GENERIC_POSES };
  for (const emotion of EMOTIONS) {
    const value = found[emotion];
    if (typeof value === 'string' && value.trim().length > 3) poses[emotion] = value.trim().replace(/\.$/, '');
  }
  return poses;
}

/** Poses that fit her, written by the model; the generic ones if it can't. */
export async function writePoses(name: string, look: string, persona: string): Promise<Record<Expression, string>> {
  try {
    const reply = await askModel([{ role: 'user', content: posesPrompt(name, look, persona) }], [], 700);
    return parsePoses(reply.content ?? '');
  } catch {
    return { ...GENERIC_POSES };
  }
}

/** Fewest emotions worth approving; the rest fall back to her design. */
export const MIN_EMOTIONS = 3;
