import { EXPRESSIONS } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';
import { askModel } from '../harness/model';
import { parseModelJson } from '../modelJson';
import { NARRATOR } from './story';
import type { Story } from './story';

/**
 * The poses a character acts in stories with: one for each mood, drawn for
 * that and kept (`frames:<id>:story:...`, generation/expressionFrames.ts).
 * Whoever they talk to stands beside them, so they are turned a little to the
 * side, down to the thighs, and never from behind.
 */

export const STORY_POSES: Record<Expression, string> = {
  neutral: 'standing relaxed, weight on one leg, one hand on hip, other arm hanging loose',
  happy: 'laughing with a friend, leaning in, both hands open in front of the chest',
  sad: 'shoulders dropped, holding own elbow with one hand, head lowered',
  surprised: 'stepping back, one hand raised before the chest, fingers spread',
  thinking: 'one arm folded, other hand at the chin, head tilted',
  embarrassed: 'one hand rubbing the back of the neck, shoulders drawn up, body turned slightly away',
  annoyed: 'hands on hips, leaning forward, chin raised',
};

/** Around every pose: where the camera is. */
export const storyShot = (pose: string) => `${pose}, three-quarter view, facing to the side, looking at another, eye level`;

export function storyPosesPrompt(name: string, look: string, persona: string): string {
  return `You direct an actor in a visual novel. The actor is ${name}. Look: ${look}. ${persona}

In each scene ${name} stands beside another character and talks with them. For each of these moods write how ${name} stands and what the hands do: ${EXPRESSIONS.join(', ')}. Every one clearly different from the others, natural, and in character: the way ${name} in particular is happy or annoyed. Standing, seen from the thighs up, turned a little to the side; never from behind, sitting or lying. Short lowercase tags separated by commas, at most 20 words. Not the face (no smile, blush or tears), only the body, and only things the look has to hold.

Answer with ONLY a JSON object with these keys: ${EXPRESSIONS.map((e) => `"${e}"`).join(', ')}. Each value is a string.`;
}

/** Poses that can't be used on a stage: turned away, or not standing. */
const OFF_STAGE = /\b(from behind|back view|from the back|over (the )?shoulder|sitting|seated|kneeling|lying|crouching|squatting)\b/i;

/** The poses from the model's answer, with the usual ones for what is missing or can't be used. Pure. */
export function readStoryPoses(answer: string): Record<Expression, string> {
  const poses = { ...STORY_POSES };
  try {
    const found = parseModelJson<Record<string, unknown>>(answer);
    for (const mood of EXPRESSIONS) {
      const pose = found[mood];
      if (typeof pose === 'string' && pose.trim().length > 3 && !OFF_STAGE.test(pose)) poses[mood] = pose.trim().replace(/\.$/, '').slice(0, 240);
    }
  } catch {
    // The usual ones then.
  }
  return poses;
}

/** Written for this character, once; the usual ones if the model can't. */
export async function writeStoryPoses(name: string, look: string, persona: string): Promise<Record<Expression, string> | null> {
  try {
    const reply = await askModel([{ role: 'user', content: storyPosesPrompt(name, look, persona) }], [], 700);
    return readStoryPoses(reply.content ?? '');
  } catch {
    return null;
  }
}

/** Who acts in a story, and in which moods: as they stand before they speak, too. Pure. */
export function moodsIn(story: Pick<Story, 'scenes'>): Map<string, Expression[]> {
  const moods = new Map<string, Set<Expression>>();
  for (const beat of story.scenes.flatMap((s) => s.beats)) {
    if (beat.kind !== 'line' || beat.who === NARRATOR) continue;
    if (!moods.has(beat.who)) moods.set(beat.who, new Set(['neutral']));
    moods.get(beat.who)!.add(beat.mood);
  }
  // After a question, they are glad or taken aback.
  if (story.scenes.some((s) => s.beats.some((b) => b.kind === 'quiz'))) for (const of of moods.values()) of.add('happy').add('surprised');
  return new Map([...moods].map(([id, of]) => [id, EXPRESSIONS.filter((e) => of.has(e))]));
}
