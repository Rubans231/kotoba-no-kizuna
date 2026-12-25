import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import { canVoice, canWrite, temperamentOf } from './barScript';
import type { Temperament } from './barScript';
import { favouriteOf } from './favourite';
import { canDraw, recordAsset, waitToDraw } from './generation/assets';
import type { GenerationTask, Producer } from './generation/queue';
import { waitForQuiet } from './generation/quiet';
import { askModel } from './harness/model';
import { parseModelJson } from './modelJson';
import { resolvePersona } from './personaResolver';
import { spokenLines } from './voice/player';
import { voiceForPersona } from './voice/voices';

/**
 * The favourite companion's moments with the player: she greets on the home
 * page and pops in during reviews, at a few moments only (a session starts,
 * a good streak, a rough patch, the end), in her own words, voice and pose.
 *
 * Made once for the favourite, in the background: her lines
 * (`cheerlines:<characterId>`, written by the model in her personality),
 * each voiced (`cheervoice:...`), and three poses drawn from her sprite
 * (`cheerpose:<characterId>:<pose>`), each as she would do it. Until they
 * are made, generic lines stand in, and her usual sprite.
 */

export type CheerMoment = 'greet_morning' | 'greet_day' | 'greet_evening' | 'greet_night' | 'review_start' | 'review_streak' | 'review_struggle' | 'review_done';
export const CHEER_MOMENTS: CheerMoment[] = ['greet_morning', 'greet_day', 'greet_evening', 'greet_night', 'review_start', 'review_streak', 'review_struggle', 'review_done'];
export type CheerPose = 'wave' | 'cheer' | 'encourage';
export const CHEER_POSES: CheerPose[] = ['wave', 'cheer', 'encourage'];

/** When each moment is, for the writer; how she looks and sounds then. */
const MOMENTS: Record<CheerMoment, { when: string; pose: CheerPose; delivery: string }> = {
  greet_morning: { when: 'the player opens the app in the morning', pose: 'wave', delivery: 'Warm, a little sleepy, glad to see them.' },
  greet_day: { when: 'the player opens the app during the day', pose: 'wave', delivery: 'Bright and glad to see them.' },
  greet_evening: { when: 'the player opens the app in the evening', pose: 'wave', delivery: 'Relaxed and warm.' },
  greet_night: { when: 'the player opens the app late at night', pose: 'wave', delivery: 'Soft, teasing them for being up late.' },
  review_start: { when: 'they start a review session', pose: 'wave', delivery: 'Encouraging, ready to go.' },
  review_streak: { when: 'they got many cards right in a row', pose: 'cheer', delivery: 'Excited and proud of them.' },
  review_struggle: { when: 'they missed a few cards in a row: lift them up, push them to keep going', pose: 'encourage', delivery: 'Kind and encouraging, believing in them.' },
  review_done: { when: 'they finished the session', pose: 'cheer', delivery: 'Proud and happy.' },
};

/** What anyone would say, until hers are written. */
const GENERIC: Record<CheerMoment, string[]> = {
  greet_morning: ['Morning! Ready for today?'],
  greet_day: ["Hey, you're here! Let's do this."],
  greet_evening: ['Evening! A little study before you rest?'],
  greet_night: ["Up this late? Let's make it count."],
  review_start: ["Alright, let's go! You've got this."],
  review_streak: ["Look at you go! Keep it up!"],
  review_struggle: ["Hey, misses are how it sticks. Keep going!"],
  review_done: ['All done! I knew you could do it.'],
};

/** Each pose as she would do it. */
const POSE_ART: Record<Temperament, Record<CheerPose, string>> = {
  energetic: { wave: 'waving with a big bright smile', cheer: 'both fists raised, cheering, overjoyed', encourage: 'fist pumped, determined encouraging smile' },
  shy: { wave: 'a small shy wave, soft smile', cheer: 'hands clasped happily at her chest, beaming', encourage: 'hands together at her chest, gentle encouraging smile' },
  elegant: { wave: 'a graceful wave, gentle smile', cheer: 'clapping gracefully, proud smile', encourage: 'hand on her heart, warm reassuring smile' },
  chaotic: { wave: 'waving wildly with both arms, grinning', cheer: 'arms thrown up, laughing, jumping', encourage: 'fired up, fist raised, determined grin' },
  cool: { wave: 'a casual two-finger salute, slight smile', cheer: 'thumbs up, confident smirk', encourage: 'calm reassuring nod, small confident smile' },
};

const PER_MOMENT = 3;
/** Written, voiced and drawn again when this changes. */
const VERSION = 1;

const linesKey = (characterId: string) => `cheerlines:${characterId}`;
const voiceKey = (characterId: string, moment: CheerMoment, i: number) => `cheervoice:${characterId}:${moment}.${i}`;
const poseKey = (characterId: string, pose: CheerPose) => `cheerpose:${characterId}:${pose}`;

function readJson<T>(value: string | undefined): T | null {
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

export function linesOf(characterId: string): Record<CheerMoment, string[]> | null {
  const saved = readJson<{ v: number; lines: Record<CheerMoment, string[]> }>(useBoundStore.getState().generatedAssets[linesKey(characterId)]);
  return saved?.v === VERSION ? saved.lines : null;
}

/** Her picture in a pose, if drawn. */
export function poseOf(characterId: string, pose: CheerPose): string | null {
  return useBoundStore.getState().generatedAssets[poseKey(characterId, pose)] ?? null;
}

/** The greeting for this hour. Pure. */
export function greetingFor(hour: number): CheerMoment {
  if (hour < 5) return 'greet_night';
  if (hour < 12) return 'greet_morning';
  if (hour < 18) return 'greet_day';
  if (hour < 23) return 'greet_evening';
  return 'greet_night';
}

/** The instructions for writing her lines. Pure. */
export function cheerPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'speechStyle'>): string {
  return `${persona.displayName} is the player's favourite companion in a learning app. Write what she says to them at these moments, in her own personality and way of speaking: like a friend who believes in them and pushes them to do their best, not a cheerleader robot. Casual, warm, short.
Her personality: ${persona.personality}
How she speaks: ${persona.speechStyle}

Each line: at most 12 words, plain everyday English in her own voice (a word of Japanese is fine if she would). ${PER_MOMENT} different lines for each moment:
${CHEER_MOMENTS.map((m) => `- ${m}: ${MOMENTS[m].when}`).join('\n')}

Reply with only JSON: {${CHEER_MOMENTS.map((m) => `"${m}": [${Array(PER_MOMENT).fill('""').join(', ')}]`).join(', ')}}`;
}

/** Her lines, cleaned: short, at most PER_MOMENT each; null if a moment has none. Pure. */
export function cleanCheers(draft: unknown): Record<CheerMoment, string[]> | null {
  if (!draft || typeof draft !== 'object') return null;
  const lines = {} as Record<CheerMoment, string[]>;
  for (const moment of CHEER_MOMENTS) {
    const given = (draft as Record<string, unknown>)[moment];
    const said = (Array.isArray(given) ? given : [])
      .filter((l): l is string => typeof l === 'string')
      .map((l) => l.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '').trim())
      .filter((l) => l && l.length <= 100);
    lines[moment] = [...new Set(said)].slice(0, PER_MOMENT);
    if (lines[moment].length === 0) return null;
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Made in the background, for the favourite
// ---------------------------------------------------------------------------

async function writeCheers(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const reply = await askModel([{ role: 'system', content: cheerPrompt(persona) }, { role: 'user', content: 'Write them now, as JSON only.' }], [], 1500);
  const lines = cleanCheers(parseModelJson(reply.content ?? ''));
  if (!lines) throw new Error('The model wrote too few of her lines');
  await recordAsset(linesKey(persona.characterId), JSON.stringify({ v: VERSION, lines }));
}

async function voiceCheer(persona: CompanionPersona, moment: CheerMoment, i: number): Promise<void> {
  const text = linesOf(persona.characterId)?.[moment]?.[i];
  if (!text) return;
  await waitForQuiet();
  const [path] = await invoke<[string, number]>('render_speech_file', { lines: spokenLines(text, voiceForPersona(persona), '', MOMENTS[moment].delivery) });
  await recordAsset(voiceKey(persona.characterId, moment, i), JSON.stringify({ v: VERSION, text, path }));
}

async function drawCheerPose(persona: CompanionPersona, pose: CheerPose): Promise<void> {
  await waitToDraw();
  const { generateBarPose } = await import('./characterArt');
  const path = await generateBarPose(persona, POSE_ART[temperamentOf(persona)][pose]);
  await recordAsset(poseKey(persona.characterId, pose), path);
}

function favouritePersona(): CompanionPersona | null {
  const { companions, proceduralCharacters } = useBoundStore.getState();
  const favourite = favouriteOf(companions);
  return favourite ? resolvePersona(favourite.characterId, proceduralCharacters) ?? null : null;
}

export const favouriteCheers: Producer = {
  group: 'Your favourite',
  available: () => Boolean(favouritePersona()) && useBoundStore.getState().settings.cheers.enabled && (canWrite() || canVoice() || canDraw()),
  missing: () => {
    const persona = favouritePersona();
    if (!persona || !useBoundStore.getState().settings.cheers.enabled) return [];
    const { generatedAssets, characterArt } = useBoundStore.getState();
    const id = persona.characterId;
    const tasks: GenerationTask[] = [];
    const lines = linesOf(id);
    if (!lines && canWrite()) tasks.push({ key: linesKey(id), label: `${persona.displayName}'s words for you`, run: () => writeCheers(persona) });
    if (lines && canVoice()) {
      for (const moment of CHEER_MOMENTS) {
        lines[moment].forEach((text, i) => {
          const voiced = readJson<{ v: number; text: string }>(generatedAssets[voiceKey(id, moment, i)]);
          if (voiced?.v !== VERSION || voiced.text !== text) tasks.push({ key: voiceKey(id, moment, i), label: `${persona.displayName}: "${text.slice(0, 40)}"`, run: () => voiceCheer(persona, moment, i) });
        });
      }
    }
    // Drawn from her sprite, so after it.
    if (canDraw() && characterArt[id]?.spriteImagePath) {
      for (const pose of CHEER_POSES) {
        if (!poseOf(id, pose)) tasks.push({ key: poseKey(id, pose), label: `${persona.displayName}, ${pose === 'wave' ? 'waving' : pose === 'cheer' ? 'cheering' : 'encouraging'}`, run: () => drawCheerPose(persona, pose) });
      }
    }
    return tasks;
  },
};

// ---------------------------------------------------------------------------
// Saying one
// ---------------------------------------------------------------------------

export interface Cheer {
  moment: CheerMoment;
  characterId: string;
  name: string;
  text: string;
  /** Her voice saying it, if made. */
  voice: string | null;
  /** Her in the moment's pose, if drawn; else her sprite is shown. */
  pose: string | null;
}

/** The line said last per moment, so that the next is another. */
const lastLine = new Map<string, number>();

/** What she says at a moment, or null without a favourite. */
export function cheerFor(moment: CheerMoment, random = Math.random()): Cheer | null {
  const persona = favouritePersona();
  if (!persona) return null;
  const id = persona.characterId;
  const mine = linesOf(id)?.[moment];
  const lines = mine ?? GENERIC[moment];
  const others = lines.map((_, i) => i).filter((i) => lines.length === 1 || i !== lastLine.get(`${id}:${moment}`));
  const index = others[Math.min(others.length - 1, Math.floor(random * others.length))];
  lastLine.set(`${id}:${moment}`, index);
  const voiced = mine ? readJson<{ v: number; text: string; path: string }>(useBoundStore.getState().generatedAssets[voiceKey(id, moment, index)]) : null;
  return {
    moment,
    characterId: id,
    name: persona.displayName,
    text: lines[index],
    voice: voiced?.v === VERSION && voiced.text === lines[index] ? voiced.path : null,
    pose: poseOf(id, MOMENTS[moment].pose),
  };
}

type Listener = (cheer: Cheer) => void;
const listeners = new Set<Listener>();

/** Shows (src/features/favourite/CheerPopIn.tsx) what she says at this moment, if cheers are on. */
export function cheer(moment: CheerMoment): void {
  const { enabled, inReviews } = useBoundStore.getState().settings.cheers;
  if (!enabled || (moment.startsWith('review_') && !inReviews)) return;
  const said = cheerFor(moment);
  if (said) for (const listener of listeners) listener(said);
}

export function onCheer(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// ---------------------------------------------------------------------------
// When she pops in during reviews
// ---------------------------------------------------------------------------

/** Answers between two pop-ins at least: she shouldn't hover. */
const COOLDOWN = 6;

/**
 * Follows the answers of a session and says when she has something to say:
 * after 5 right in a row (then every 10 more), or 3 misses out of the last 4.
 * Ratings: 1 again (a miss), 2-4 remembered.
 */
export class ReviewCheers {
  private streak = 0;
  private recent: boolean[] = [];
  private since = COOLDOWN;

  rated(rating: number): CheerMoment | null {
    const right = rating > 1;
    this.streak = right ? this.streak + 1 : 0;
    this.recent = [...this.recent.slice(-3), right];
    this.since++;
    if (this.since < COOLDOWN) return null;
    let moment: CheerMoment | null = null;
    if (right && (this.streak === 5 || (this.streak > 5 && (this.streak - 5) % 10 === 0))) moment = 'review_streak';
    else if (!right && this.recent.filter((r) => !r).length >= 3) moment = 'review_struggle';
    if (moment) this.since = 0;
    return moment;
  }
}
