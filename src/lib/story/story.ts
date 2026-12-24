import { EXPRESSIONS, isExpression } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';

/**
 * A story the companions act out, to learn from: written by the language
 * model, drawn, photographed and voiced in the background (producer.ts), and
 * played full screen (src/features/story/). A "moment" is the same thing,
 * short, with one companion in her own room: what happens by itself in chat.
 */

export const NARRATOR = 'narrator';

/** The sounds a place can have behind it (src-tauri/src/ambience.rs makes them). */
export const SOUNDS = ['cafe', 'crowd', 'classroom', 'train', 'street', 'park', 'rain', 'beach', 'night', 'quiet'] as const;
export type PlaceSound = (typeof SOUNDS)[number];

/** A sound for a place the model didn't give one, from what it looks like. Pure. */
export function guessSound(look: string): PlaceSound {
  const l = look.toLowerCase();
  const rules: [RegExp, PlaceSound][] = [
    [/\b(caf[eé]|coffee|tea ?house|restaurant|diner|bakery|bar|izakaya|kitchen)\b/, 'cafe'],
    [/\b(train|subway|metro|station|platform|tram|carriage|shinkansen)\b/, 'train'],
    [/\b(rain|storm|drizzl)/, 'rain'],
    [/\b(beach|sea|ocean|shore|coast|harbou?r|pier|waves?)\b/, 'beach'],
    [/\b(night|moon|stars?|campfire|midnight)\b/, 'night'],
    [/\b(park|garden|forest|woods?|meadow|field|shrine|mountain|river|countryside)\b/, 'park'],
    [/\b(street|city|market|crossing|downtown|shopping|alley|town)\b/, 'street'],
    [/\b(classroom|school|lecture|hall|campus)\b/, 'classroom'],
    [/\b(festival|crowd|stadium|concert|museum|mall|airport)\b/, 'crowd'],
  ];
  return rules.find(([pattern]) => pattern.test(l))?.[1] ?? 'quiet';
}

export interface Place {
  id: string;
  /** What it looks like, for the picture. */
  look: string;
  /** What is heard there, softly, behind the voices. */
  sound?: PlaceSound;
  /** Undefined until made; empty if it couldn't be. */
  image?: string;
}

export interface Prop {
  id: string;
  name: string;
  /** A real thing, best shown as a photo (an amoeba), if the web is allowed. */
  real: boolean;
  look: string;
  image?: string;
  /** For a photo: who took it, its licence. */
  credit?: string;
}

export type Beat =
  | {
      kind: 'line';
      /** A character ID of the cast, or NARRATOR. */
      who: string;
      say: string;
      mood: Expression;
      /** A prop that appears with this line. */
      show?: string;
      /** Her voice, made ahead; none without a voice. Empty: it couldn't be made, the line is shown as text. */
      audio?: string;
    }
  | { kind: 'quiz'; question: string; choices: string[]; answer: number; why: string };

export interface Scene {
  place: string;
  beats: Beat[];
}

/** Where what a story teaches came from. */
export interface StorySource {
  title: string;
  url?: string;
  /** The player's own material, or a trusted site found for it. */
  from: 'material' | 'web';
}

/** What a story is: a lesson about the subject, or for a language, its culture or the host's own life. */
export type StoryMode = 'lesson' | 'culture' | 'personal';

export interface Story {
  id: string;
  kind: 'story' | 'moment';
  subjectId: string | null;
  /** Whose story it is: she leads, the other is her guest. */
  host?: string;
  mode?: StoryMode;
  sources?: StorySource[];
  title: string;
  /** What it teaches, in one sentence. */
  lesson: string;
  cast: string[];
  places: Place[];
  props: Prop[];
  scenes: Scene[];
  /** Cards to keep at the end. */
  takeaways: { front: string; back: string }[];
  /** writing: being made. ready: everything drawn and voiced. */
  status: 'drawing' | 'ready';
  createdAt: string;
  seen: boolean;
}

/** The shape the model writes; loosely, since small models wander. */
interface Draft {
  title?: unknown;
  lesson?: unknown;
  places?: unknown;
  props?: unknown;
  scenes?: unknown;
  takeaways?: unknown;
}

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);

/**
 * Which choice is right, however the model wrote it: its index, its
 * number counted from 1, a letter, or the choice itself. -1 if it can't
 * be told. Pure.
 */
export function answerIndex(raw: unknown, choices: string[]): number {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 0 && raw < choices.length) return raw;
    // Counted from 1: the last one.
    return raw === choices.length ? raw - 1 : -1;
  }
  if (typeof raw !== 'string') return -1;
  const said = raw.trim();
  if (/^\d+$/.test(said)) return answerIndex(Number(said), choices);
  const letter = /^\(?([a-d])[).]?$/i.exec(said);
  if (letter) {
    const i = letter[1].toLowerCase().charCodeAt(0) - 97;
    return i < choices.length ? i : -1;
  }
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const exact = choices.findIndex((c) => plain(c) === plain(said));
  if (exact >= 0) return exact;
  const partial = choices.map((c, i) => [i, plain(c)] as const).filter(([, c]) => c && (plain(said).includes(c) || c.includes(plain(said))));
  return partial.length === 1 ? partial[0][0] : -1;
}

export const LIMITS = { places: 3, props: 4, beats: 28, quizzes: 2, takeaways: 5, say: 240 } as const;

/**
 * A story from what the model wrote, made safe to play: names of the cast
 * mapped to their IDs, anyone else the narrator, unknown moods neutral,
 * props and places that are named but not described dropped, quizzes with
 * an answer among their choices, and everything kept short. Null if nothing
 * playable is left.
 */
export function normalizeStory(draft: Draft, cast: { id: string; name: string }[], meta: Pick<Story, 'id' | 'kind' | 'subjectId' | 'createdAt'>): Story | null {
  const who = (value: unknown): string => {
    const name = text(value, 60).toLowerCase();
    const found = cast.find((c) => c.id.toLowerCase() === name || c.name.toLowerCase() === name || name.startsWith(c.name.toLowerCase()));
    return found ? found.id : NARRATOR;
  };
  const places: Place[] = list(draft.places)
    .map((p) => p as Record<string, unknown>)
    .map((p) => {
      const look = text(p?.look, 300);
      const sound = text(p?.sound, 20).toLowerCase();
      return { id: slug(text(p?.id, 40) || text(p?.look, 40)), look, sound: (SOUNDS as readonly string[]).includes(sound) ? (sound as PlaceSound) : guessSound(look) };
    })
    .filter((p) => p.id && p.look)
    .slice(0, LIMITS.places);
  const props: Prop[] = list(draft.props)
    .map((p) => p as Record<string, unknown>)
    .map((p) => ({ id: slug(text(p?.id, 40) || text(p?.name, 40)), name: text(p?.name, 60) || text(p?.id, 60), real: p?.real === true, look: text(p?.look, 300) || text(p?.name, 60) }))
    .filter((p) => p.id && p.name)
    .slice(0, LIMITS.props);
  let beatsLeft = LIMITS.beats;
  let quizzesLeft = LIMITS.quizzes;
  const scenes: Scene[] = [];
  for (const raw of list(draft.scenes)) {
    const scene = raw as Record<string, unknown>;
    const place = slug(text(scene?.place, 40));
    const beats: Beat[] = [];
    for (const b of list(scene?.beats)) {
      if (beatsLeft <= 0) break;
      const beat = b as Record<string, unknown>;
      const question = text(beat?.quiz ?? beat?.question, 200);
      const choices = list(beat?.choices).map((c) => text(c, 80)).filter(Boolean).slice(0, 4);
      const answer = answerIndex(beat?.answer ?? beat?.correct ?? beat?.answer_index ?? beat?.right, choices);
      if (question && choices.length >= 2) {
        if (quizzesLeft > 0 && answer >= 0) {
          beats.push({ kind: 'quiz', question, choices, answer, why: text(beat?.why, 240) });
          quizzesLeft--;
          beatsLeft--;
        }
        continue;
      }
      const say = text(beat?.say ?? beat?.line ?? beat?.text, LIMITS.say);
      if (!say) continue;
      const show = slug(text(beat?.show, 40));
      beats.push({ kind: 'line', who: who(beat?.who), say, mood: isExpression(beat?.mood) ? beat.mood : 'neutral', ...(props.some((p) => p.id === show) ? { show } : {}) });
      beatsLeft--;
    }
    if (beats.length) scenes.push({ place: places.some((p) => p.id === place) ? place : (places[0]?.id ?? ''), beats });
  }
  const lines = scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line');
  if (lines.length < 2 || (meta.kind === 'story' && places.length === 0)) return null;
  // A story asks the reader at least once; without a question that works, it is written again.
  if (meta.kind === 'story' && !scenes.some((s) => s.beats.some((b) => b.kind === 'quiz'))) return null;
  const takeaways = list(draft.takeaways)
    .map((t) => t as Record<string, unknown>)
    .map((t) => ({ front: text(t?.front, 160), back: text(t?.back, 300) }))
    .filter((t) => t.front && t.back)
    .slice(0, LIMITS.takeaways);
  const used = new Set(scenes.flatMap((s) => s.beats).flatMap((b) => (b.kind === 'line' && b.show ? [b.show] : [])));
  return {
    ...meta,
    title: text(draft.title, 80) || 'A story',
    lesson: text(draft.lesson, 200),
    cast: cast.map((c) => c.id),
    places,
    // Only props that appear are made.
    props: props.filter((p) => used.has(p.id)),
    scenes,
    takeaways,
    status: 'drawing',
    seen: false,
  };
}

export type Slot = 'left' | 'center' | 'right';

/** Who stands where in a scene, in the order they first speak: one in the middle, two either side, three across. */
export function stageOf(beats: Beat[]): Record<string, Slot> {
  const people: string[] = [];
  for (const beat of beats) if (beat.kind === 'line' && beat.who !== NARRATOR && !people.includes(beat.who)) people.push(beat.who);
  const slots: Slot[][] = [[], ['center'], ['left', 'right'], ['left', 'center', 'right']];
  const chosen = slots[Math.min(3, people.length)];
  return Object.fromEntries(people.slice(0, 3).map((who, i) => [who, chosen[i]]));
}

/** What is left to make before a story can be played, in the order it is made. */
/** How far along a story still being made is, 0..1. Narration has no voice to make. Pure. */
export function madeShare(story: Story): number {
  const lines = story.scenes.flatMap((s) => s.beats).filter((b) => b.kind === 'line' && b.who !== NARRATOR);
  const steps = story.places.length + story.props.length + lines.length;
  const done = [...story.places, ...story.props].filter((p) => p.image !== undefined).length + lines.filter((b) => b.kind === 'line' && b.audio !== undefined).length;
  return steps ? done / steps : 0;
}

export function nextToMake(story: Story, canVoice: boolean): { kind: 'place'; place: Place } | { kind: 'prop'; prop: Prop } | { kind: 'voice'; scene: number; beat: number } | null {
  // An empty image was tried and can't be had (no ComfyUI, no photo): shown without it.
  for (const place of story.places) if (place.image === undefined) return { kind: 'place', place };
  for (const prop of story.props) if (prop.image === undefined) return { kind: 'prop', prop };
  if (canVoice)
    for (const [s, scene] of story.scenes.entries())
      for (const [b, beat] of scene.beats.entries()) if (beat.kind === 'line' && beat.audio === undefined && beat.who !== NARRATOR) return { kind: 'voice', scene: s, beat: b };
  return null;
}

export interface StoryBrief {
  subject: { name: string; level: string; language: string };
  topic: string;
  /** The host first: it is her story. */
  cast: { id: string; name: string; personality: string; speechStyle: string }[];
  mode: StoryMode;
  /** What to teach from: the player's material, or a trusted page. Null: general knowledge. */
  grounding: { text: string; from: 'material' | 'web' } | null;
  /** For a personal story: what the host has been up to lately. */
  hostLife?: string;
  languageName?: string;
}

const MODE_RULES: Record<StoryMode, (b: StoryBrief) => string> = {
  lesson: (b) => `This story teaches: ${b.topic}. Every scene teaches something true and concrete about it.`,
  culture: (b) =>
    `This story is about the culture of ${b.languageName ?? 'the language'}: a custom, a food, a festival, manners, everyday life or pop culture${b.topic ? ` (it may touch on: ${b.topic})` : ''}. Weave in useful words and short phrases in ${b.languageName ?? 'the language'}, each with its meaning right after it, as people would in conversation.`,
  personal: (b) =>
    `This story is ${b.cast[0].name}'s own: something from her life she tells and acts out${b.hostLife ? ` (lately: ${b.hostLife})` : ''}. Through it, teach useful words and phrases in ${b.languageName ?? 'the language'}${b.topic ? ` around: ${b.topic}` : ''}, each with its meaning right after it.`,
};

/** The instructions for the model, for a story. */
export function storyPrompt(brief: StoryBrief): string {
  const { subject, cast, grounding } = brief;
  const [host, ...guests] = cast;
  return `You write short visual-novel scenes that teach. The reader is learning ${subject.name} (level: ${subject.level || 'beginner'}).
${MODE_RULES[brief.mode](brief)}
${
  grounding
    ? `\nSOURCE (${grounding.from === 'material' ? "the reader's own study material: teach from it first" : 'a trusted reference'}). Base the facts, words and examples on it; add nothing that contradicts it:\n"""\n${grounding.text}\n"""\n`
    : ''
}
It is ${host.name}'s story: she hosts it${guests.length ? `, and ${guests.map((g) => g.name).join(' and ')} ${guests.length > 1 ? 'are' : 'is'} her guest` : ''}. Like two hosts of a show: she leads, ${guests.length ? 'her guest reacts, asks, jokes and gets things wrong, they banter and' : 'she'} sometimes turn${guests.length ? '' : 's'} to the reader ("you").
The cast:
${cast.map((c) => `- id "${c.id}", ${c.name}: ${c.personality} Speaks: ${c.speechStyle}`).join('\n')}

Rules:
- 2 scenes, 5 to 8 lines each. Lines are short (one or two sentences), in character, fun.
- Show, don't lecture: they discover, argue, make mistakes and correct each other.
- Set scenes somewhere with life when it fits: a café, a train, a street market, a park, a festival, a classroom, a beach at dusk. Each place has a "sound", one of: ${SOUNDS.join(', ')}.
- "mood" is one of: ${EXPRESSIONS.join(', ')}.
- A "prop" is an object the story shows (a diagram, an animal, a dish, a tool). Set "real": true for real things best shown as a photograph (a living cell, a planet, a landmark, a dish).
- In each scene, put one quiz for the reader where it fits: {"quiz": "...", "choices": ["...", "...", "..."], "answer": <index of the right choice>, "why": "..."}.
- "takeaways": 3 to 5 flashcards of what was learned.
- Only English, except words of the language being learned.

Reply with only JSON, no markdown:
{"title": "...", "lesson": "what the reader learns, one sentence",
 "places": [{"id": "short_id", "look": "what it looks like, for a painter, no people", "sound": "cafe"}],
 "props": [{"id": "short_id", "name": "...", "real": false, "look": "what it looks like"}],
 "scenes": [{"place": "short_id", "beats": [{"who": "cast id or narrator", "say": "...", "mood": "happy", "show": "prop id, optional"}]}],
 "takeaways": [{"front": "...", "back": "..."}]}`;
}

/** The instructions for a moment: a short scene of hers, unscripted-feeling, in her room. */
export function momentPrompt(persona: { id: string; name: string; personality: string; speechStyle: string }, mood: string, recent: string): string {
  return `Write a tiny scene (4 to 7 lines) where ${persona.name} suddenly ${mood}, talking to the reader ("you") in her room, as if it just happened in the middle of a chat. She is: ${persona.personality} She speaks: ${persona.speechStyle}
${recent ? `Lately you two talked about: ${recent}` : ''}
Keep it warm and in character, a little playful; short lines; vary her mood (one of: ${EXPRESSIONS.join(', ')}).
Reply with only JSON, no markdown:
{"title": "...", "scenes": [{"place": "room", "beats": [{"who": "${persona.id}", "say": "...", "mood": "happy"}]}]}`;
}

/** The kinds of moment, each a different way she catches the reader off guard. */
export const MOMENT_MOODS = [
  'teases the reader about how hard they have been studying',
  'gets flustered after accidentally saying something sweet',
  'challenges the reader to a tiny quiz game and gloats',
  'worries the reader is tired and fusses over them',
  'shares an excited discovery she just made',
  'pretends to sulk because the reader ignored her',
];
