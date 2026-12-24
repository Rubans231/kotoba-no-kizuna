import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { Expression } from '../core/types/expression';
import type { BarEvent, Bend, Side } from './barGame';
import { askModel } from './harness/model';
import { parseModelJson } from './modelJson';
import { recordAsset } from './generation/assets';
import type { GenerationTask, Producer } from './generation/queue';
import { waitForQuiet } from './generation/quiet';
import { canDraw, waitToDraw } from './generation/assets';
import { deleteGeneratedAssets } from './db';
import { pooledPersonas } from './generation/companionPool';
import { spokenLines } from './voice/player';
import { voiceForPersona } from './voice/voices';

/**
 * What the one across the bar says in the Random banner's duel, planned and
 * voiced ahead. Everyone who may sit there waits in the companion pool, so
 * for each of them, in the background: the language model writes her lines
 * in her own personality (`barscript:<characterId>`), then each is voiced
 * (`barvoice:<characterId>:<slot>`). In the duel a line is played whole and
 * the game waits for it, so no line cuts off another.
 *
 * The drunker she is, the happier and wilder: three levels, each with its
 * own lines, delivery and pace, and her body follows (bar.css).
 */

export type Tier = 'sober' | 'tipsy' | 'drunk';
export const TIERS: Tier[] = ['sober', 'tipsy', 'drunk'];

/** Her level from her meter. Pure. */
export const tierOf = (drunk: number): Tier => (drunk >= 70 ? 'drunk' : drunk >= 35 ? 'tipsy' : 'sober');

/** How each level sounds: the voice's direction, and how fast it plays. */
export const TIER_VOICE: Record<Tier, { delivery: string; pace: number }> = {
  sober: { delivery: 'Teasing, playful and confident, a sly smile in the voice.', pace: 1 },
  tipsy: { delivery: 'Tipsy: giggly, bubbly and excited, words tumbling out a little fast, happily slurred.', pace: 1.06 },
  drunk: { delivery: 'Very drunk and hyper: loud, giggling between words, sing-song, slurring and stretching the vowels, with hiccups.', pace: 1.1 },
};

/** How a level asks the writer to write. */
const TIER_STYLE: Record<Tier, string> = {
  sober: 'sober: sly, teasing, in control',
  tipsy: 'tipsy: giggly, bubbly, happier and more playful, a little too loud, laughs at everything ("hehe", "ahaha")',
  drunk: 'very drunk: hyper and delighted, slurring, stretched words ("sooo", "heeey"), a "hic" in the middle, laughing, affectionate, maybe humming',
};

/**
 * How she is, for how she moves and looks when she drinks: an energetic one
 * cheers and hops, a shy one hides behind her glass, an elegant one sways
 * and winks, a chaotic one stumbles and spins, a cool one leans and smirks.
 */
export type Temperament = 'energetic' | 'shy' | 'elegant' | 'chaotic' | 'cool';

/** Her temperament, from her personality and kind. Pure. */
export function temperamentOf(persona: Pick<CompanionPersona, 'personality' | 'archetype'>): Temperament {
  const text = persona.personality.toLowerCase();
  const score: Record<Temperament, number> = {
    energetic: (text.match(/energetic|cheer|bubbly|loud|sunny|enthusias|lively|sporty|excit|upbeat|bright/g) ?? []).length + (persona.archetype === 'idol' ? 2 : 0),
    shy: (text.match(/shy|timid|quiet|gentle|soft-spoken|nervous|bashful|reserved|meek|introvert/g) ?? []).length,
    elegant: (text.match(/elegan|refined|graceful|calm|poised|sophisticat|noble|mature|polite|composed/g) ?? []).length + (persona.archetype === 'historian' ? 1 : 0),
    chaotic: (text.match(/chaotic|mischiev|prank|wild|reckless|clumsy|silly|hyper|goofy|gremlin/g) ?? []).length + (persona.archetype === 'big_sister' ? 1 : 0),
    cool: (text.match(/cool|aloof|stoic|sharp|sarcas|blunt|deadpan|confident|dry|serious|analytic/g) ?? []).length + (persona.archetype === 'detective' || persona.archetype === 'professor' ? 1 : 0),
  };
  return (Object.keys(score) as Temperament[]).reduce((best, t) => (score[t] > score[best] ? t : best), 'energetic');
}

/** Pictures of her drinking: a pose for each level she gets to, and passed out. */
export type PoseLevel = 'tipsy' | 'drunk' | 'out';
export const POSE_LEVELS: PoseLevel[] = ['tipsy', 'drunk', 'out'];

/** What each pose looks like, for the painter, by temperament. */
export const POSE_ART: Record<Temperament, Record<Exclude<PoseLevel, 'out'>, string>> = {
  energetic: {
    tipsy: 'raising a glass high in a toast, big open-mouthed grin, light blush on cheeks, leaning forward excitedly',
    drunk: 'both arms thrown up in celebration, holding a glass, laughing with eyes squeezed shut, heavy blush, messy hair, drunk',
  },
  shy: {
    tipsy: 'holding a glass with both hands in front of her mouth, shy smile, blushing, eyes looking away',
    drunk: 'giggling behind her hand, very red face, dizzy swirly eyes, hugging a glass to her chest, swaying, drunk',
  },
  elegant: {
    tipsy: 'holding a wine glass elegantly by the stem, sly half smile, light blush, one eyebrow raised',
    drunk: 'hand on hip, playful wink, flushed cheeks, hair slightly undone, loosened collar, glass tilted, tipsy and drunk',
  },
  chaotic: {
    tipsy: 'peace sign with one hand, tongue out, glass in the other hand, blush, mischievous grin',
    drunk: 'leaning sideways off balance, dizzy swirly eyes, hiccup, laughing, very flushed, glass sloshing, drunk',
  },
  cool: {
    tipsy: 'arms crossed holding a glass, confident smirk, faint blush',
    drunk: 'chin resting on her hand, half-lidded eyes, lopsided smile, flushed cheeks, relaxed and drunk',
  },
};
export const OUT_POSE = 'asleep, eyes closed, head tilted to the side and resting on her arms, slumped, flushed cheeks, peaceful, passed out drunk';

/** How she moves at each level (bar.css bar__body--<name>): her own ways, more of them and faster the drunker. */
export const MOTIONS: Record<Temperament, Record<Exclude<Tier, 'sober'>, string[]>> = {
  energetic: { tipsy: ['bounce', 'toast', 'giggle'], drunk: ['hop', 'bounce', 'cheer-sway', 'toast', 'spin'] },
  shy: { tipsy: ['fidget', 'sway-small', 'peek'], drunk: ['fidget', 'hide', 'wobble-small', 'giggle', 'peek'] },
  elegant: { tipsy: ['glide', 'lean', 'toast'], drunk: ['glide', 'twirl', 'lean', 'toast', 'sway-wide'] },
  chaotic: { tipsy: ['giggle', 'zigzag', 'bounce'], drunk: ['stumble', 'wobble', 'spin', 'zigzag', 'sing'] },
  cool: { tipsy: ['lean', 'nod', 'toast'], drunk: ['slump', 'lean', 'slow-sway', 'nod', 'sing'] },
};

export type Moment =
  | 'start' | 'choose' | 'youHit' | 'herHit' | 'bothSafe' | 'spared' | 'swap' | 'ward'
  | 'holds' | 'cornered' | 'peek' | 'shuffle' | 'chaser' | 'lastOrders' | 'youOut' | 'herOut';

/** What each moment is, for the writer. */
const MOMENTS: Record<Moment, { when: string; tiers: Tier[]; variants: number }> = {
  start: { when: 'the duel begins: greet the player across the bar, set the stakes (whoever passes out first loses)', tiers: ['sober'], variants: 2 },
  choose: { when: 'the player picked a glass; she picks her own', tiers: TIERS, variants: 2 },
  youHit: { when: 'the player drank the strong glass', tiers: TIERS, variants: 2 },
  herHit: { when: 'she drank the strong glass herself', tiers: TIERS, variants: 2 },
  bothSafe: { when: 'both glasses were mild, nothing happened', tiers: TIERS, variants: 2 },
  spared: { when: 'the player dodged the strong glass thanks to a trick', tiers: ['sober'], variants: 1 },
  swap: { when: 'the player swapped glasses with her', tiers: ['sober'], variants: 1 },
  ward: { when: "the player's glass was only water (their Ward card)", tiers: ['sober'], variants: 1 },
  holds: { when: 'she nearly passed out but holds on', tiers: ['drunk'], variants: 1 },
  cornered: { when: 'the only glass left for her is the strong one the player peeked', tiers: ['tipsy'], variants: 1 },
  peek: { when: 'the player peeked into a glass', tiers: ['sober'], variants: 1 },
  shuffle: { when: 'she shuffles the glasses around', tiers: ['tipsy'], variants: 1 },
  chaser: { when: 'chaser rule: strong glasses now hit harder', tiers: ['tipsy'], variants: 1 },
  lastOrders: { when: 'last orders: no more cards', tiers: ['drunk'], variants: 1 },
  youOut: { when: 'the player passed out: she wins and claims their soul', tiers: ['drunk'], variants: 1 },
  herOut: { when: 'she is about to pass out: she loses and yields, sleepily', tiers: ['drunk'], variants: 1 },
};

/** A line's place in the script: `moment.tier.n`. */
export const slotId = (moment: Moment, tier: Tier, n: number) => `${moment}.${tier}.${n}`;

/** Every line to plan and voice, in the order the duel needs them. Pure. */
export function allSlots(): string[] {
  return (Object.keys(MOMENTS) as Moment[]).flatMap((moment) =>
    MOMENTS[moment].tiers.flatMap((tier) => Array.from({ length: MOMENTS[moment].variants }, (_, n) => slotId(moment, tier, n))),
  );
}

/** For anyone without her own script (the house, or before it is written). */
const GENERIC: Record<string, string> = {
  'start.sober.0': 'Three glasses, one of them bites. Pick one, darling.',
  'start.sober.1': "Ooh, you actually came. Let's see how long you last.",
  'choose.sober.0': 'Mm... let me choose mine.',
  'choose.sober.1': 'Then I take... this one.',
  'choose.tipsy.0': 'Hehe, eeny, meeny... this one!',
  'choose.tipsy.1': 'Ooh, pretty one. Mine!',
  'choose.drunk.0': 'Which one... hic... ALL of them! Hehe, no, this one.',
  'choose.drunk.1': 'Lalala, I pick... that one! Ahaha!',
  'youHit.sober.0': "Oh? That one was strong, wasn't it?",
  'youHit.sober.1': 'Careful, careful. You look a little green.',
  'youHit.tipsy.0': 'Ahaha! Your face! Do it again!',
  'youHit.tipsy.1': 'Hehe, bottoms up, sweetie!',
  'youHit.drunk.0': 'Wheee! You\'re spinning too, riiight? Hehe!',
  'youHit.drunk.1': 'Ahaha! Sooo strong! I love you, you know that? Hic!',
  'herHit.sober.0': 'Ngh... that was cheating. Do it again.',
  'herHit.sober.1': "It's fine. I'm fine. I only just started.",
  'herHit.tipsy.0': 'Whoa, hehe, that one tickles!',
  'herHit.tipsy.1': 'Ooh, my cheeks are warm. Ahaha!',
  'herHit.drunk.0': 'Hic! Oh nooo, the room is dancing! Hehe!',
  'herHit.drunk.1': 'Wooo! Again! Again! Hic!',
  'bothSafe.sober.0': 'Nothing yet. How dull.',
  'bothSafe.sober.1': 'Mm, sweet. Pick again.',
  'bothSafe.tipsy.0': 'Hehe, juice! Boring, boring!',
  'bothSafe.tipsy.1': "Still standing? Let's make it fun!",
  'bothSafe.drunk.0': 'Heeey, this is just water! Hic! Ahaha!',
  'bothSafe.drunk.1': 'Lalala, nothing happened, lalala!',
  'spared.sober.0': "You looked at it, didn't you. Naughty.",
  'swap.sober.0': 'You swapped them?! You sneaky little thing!',
  'ward.sober.0': 'Water in your glass? How very sober of you.',
  'holds.drunk.0': "Nope! Not done! Hic! I'm... totally fine! Hehe!",
  'cornered.tipsy.0': 'The only glass left is... that one? Hehe... uh oh.',
  'peek.sober.0': 'Peeking? How sneaky.',
  'shuffle.tipsy.0': 'Shuffle, shuffle! Hehe, where did it go?',
  'chaser.tipsy.0': 'Chaser time! Everything hits harder now, hehe!',
  'lastOrders.drunk.0': 'Laaast orders! No more tricks! Hic!',
  'youOut.drunk.0': 'Ahaha! Night night, darling! Your soul is miiine!',
  'herOut.drunk.0': 'Hic... you win... take me home... zzz.',
};

export interface BarLine {
  text: string;
  /** Her voice for it, if made. */
  path?: string;
  seconds?: number;
}

/** How lines are voiced now: lines voiced another way are voiced again. 2: one steady direction, unless the player wants feelings. */
const VOICING = 2;

interface Voiced {
  /** VOICING when made. */
  v?: number;
  text: string;
  path: string;
  seconds: number;
}

const scriptKey = (characterId: string) => `barscript:${characterId}`;
const voiceKey = (characterId: string, slot: string) => `barvoice:${characterId}:${slot}`;
const poseKey = (characterId: string, level: PoseLevel) => `barpose:${characterId}:${level}`;

/** A picture of her at this level, if drawn. */
export function barPose(characterId: string | null, level: PoseLevel): string | null {
  return characterId ? (useBoundStore.getState().generatedAssets[poseKey(characterId, level)] ?? null) : null;
}

/** Draws her at a level, in a pose of her temperament. */
export async function drawPose(persona: CompanionPersona, level: PoseLevel): Promise<void> {
  const { generateBarPose } = await import('./characterArt');
  const description = level === 'out' ? OUT_POSE : POSE_ART[temperamentOf(persona)][level];
  const path = await generateBarPose(persona, description);
  await recordAsset(poseKey(persona.characterId, level), path);
}

/** Who is about to sit across the bar, whose things are never tidied away. */
let seated: string | null = null;
export const setSeated = (characterId: string | null) => {
  seated = characterId;
};

function readJson<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

/** Her script, or null if not written yet. */
export function scriptOf(characterId: string): Record<string, string> | null {
  return readJson<Record<string, string>>(useBoundStore.getState().generatedAssets[scriptKey(characterId)]);
}

/** The text of a line: hers if written, else the generic one. */
export function lineText(characterId: string | null, slot: string): string {
  return (characterId && scriptOf(characterId)?.[slot]) || GENERIC[slot] || '';
}

/** A line with her voice, if it has been made for this text. */
export function barLine(characterId: string | null, slot: string): BarLine {
  const text = lineText(characterId, slot);
  if (!characterId) return { text };
  const voiced = readJson<Voiced>(useBoundStore.getState().generatedAssets[voiceKey(characterId, slot)]);
  return voiced && voiced.text === text && voiced.v === VOICING ? { text, path: voiced.path, seconds: voiced.seconds } : { text };
}

/** Which line is said for a round's events, at her level, and how she looks saying it. The drunker, the happier. Pure. */
export function reactionMoment(events: BarEvent[], tier: Tier): { moment: Moment; mood: Expression } {
  const has = (kind: BarEvent['kind']) => events.some((e) => e.kind === kind);
  const out = events.find((e): e is Extract<BarEvent, { kind: 'out' }> => e.kind === 'out');
  if (out) return out.who === 'you' ? { moment: 'youOut', mood: 'happy' } : { moment: 'herOut', mood: 'embarrassed' };
  const hit = (who: Side) => events.some((e) => e.kind === 'drink' && e.who === who && e.strong);
  const merry = tier !== 'sober';
  if (has('swap') && (hit('you') || hit('her'))) return { moment: 'swap', mood: hit('her') ? (merry ? 'embarrassed' : 'annoyed') : 'surprised' };
  if (hit('her')) {
    if (has('cornered')) return { moment: 'cornered', mood: 'embarrassed' };
    return { moment: 'herHit', mood: tier === 'drunk' ? 'happy' : tier === 'tipsy' ? 'embarrassed' : 'annoyed' };
  }
  if (hit('you')) return { moment: 'youHit', mood: 'happy' };
  if (has('holds')) return { moment: 'holds', mood: 'happy' };
  if (has('ward')) return { moment: 'ward', mood: merry ? 'happy' : 'thinking' };
  if (has('spared')) return { moment: 'spared', mood: 'surprised' };
  return { moment: 'bothSafe', mood: merry ? 'happy' : 'neutral' };
}

/** The slot for a moment at her level: its own level if it has one, else the nearest; a random variant. Pure. */
export function slotFor(moment: Moment, tier: Tier, random: () => number = Math.random): string {
  const { tiers, variants } = MOMENTS[moment];
  const own = tiers.includes(tier) ? tier : tiers.reduce((best, t) => (Math.abs(TIERS.indexOf(t) - TIERS.indexOf(tier)) < Math.abs(TIERS.indexOf(best) - TIERS.indexOf(tier)) ? t : best));
  return slotId(moment, own, Math.floor(random() * variants));
}

/** The level a slot is written at. Pure. */
export const tierOfSlot = (slot: string): Tier => slot.split('.')[1] as Tier;

export const bendMoment = (bend: Bend): Moment => bend;

/** The instructions for writing her script. Pure. */
export function scriptPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'speechStyle'>): string {
  const slots = allSlots().map((slot) => {
    const [moment, tier] = slot.split('.') as [Moment, Tier];
    return `"${slot}": ${MOMENTS[moment].when}; she is ${TIER_STYLE[tier]}`;
  });
  return `You write the lines of ${persona.displayName} in a drinking duel game at a neon bar: three glasses a round, one is strong, whoever passes out first loses. She is the player's opponent and flirts, teases and has fun.
Her personality: ${persona.personality}
How she speaks: ${persona.speechStyle}

The drunker she gets, the happier, more playful and more hyperactive she is. Write each line as it should be SAID ALOUD: the giggles, hiccups ("hic") and stretched words go into the text itself.
Each line: one or two short sentences, at most 14 words, English, in her own voice. Lines of the same moment must differ.

The lines (id: when it is said; her state):
${slots.join('\n')}

Reply with only JSON, one string per id: {"start.sober.0": "...", ...}`;
}

/** Her script, cleaned: only known ids, short lines. Pure. */
export function cleanScript(draft: unknown): Record<string, string> {
  const script: Record<string, string> = {};
  if (!draft || typeof draft !== 'object') return script;
  const known = new Set(allSlots());
  for (const [slot, text] of Object.entries(draft as Record<string, unknown>)) {
    if (!known.has(slot) || typeof text !== 'string') continue;
    const line = text.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '').trim();
    if (line && line.length <= 160) script[slot] = line;
  }
  return script;
}

export async function writeScript(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const reply = await askModel([{ role: 'system', content: scriptPrompt(persona) }, { role: 'user', content: 'Write them now, as JSON only.' }], [], 3000);
  const script = cleanScript(parseModelJson(reply.content ?? ''));
  // A few missing ones are said in the generic words; most missing means it went wrong.
  if (Object.keys(script).length < allSlots().length / 2) throw new Error('The model wrote too few of her lines');
  await recordAsset(scriptKey(persona.characterId), JSON.stringify(script));
}

/** One voicing at a time per line, shared by the background and a duel that needs it now. */
const voicing = new Map<string, Promise<void>>();

/** Voices a line of hers, if it isn't voiced for its current text. */
export function voiceLine(persona: CompanionPersona, slot: string): Promise<void> {
  const key = voiceKey(persona.characterId, slot);
  const running = voicing.get(key);
  if (running) return running;
  const job = (async () => {
    const text = lineText(persona.characterId, slot);
    if (!text || barLine(persona.characterId, slot).path) return;
    const lines = spokenLines(text, voiceForPersona(persona), '', TIER_VOICE[tierOfSlot(slot)].delivery);
    const [path, seconds] = await invoke<[string, number]>('render_speech_file', { lines });
    await recordAsset(key, JSON.stringify({ v: VOICING, text, path, seconds } satisfies Voiced));
  })().finally(() => voicing.delete(key));
  voicing.set(key, job);
  return job;
}

export const canWrite = () => {
  const llm = useBoundStore.getState().engines.llm;
  return Boolean(llm && (!llm.problem || llm.state === 'external'));
};
export const canVoice = () => {
  const voice = useBoundStore.getState().engines.voice;
  return Boolean(voice && (!voice.problem || voice.state === 'external'));
};

/** Her drinking pictures still to draw: once her sprite is, since they are drawn from it. */
export function poseTasks(persona: CompanionPersona, quietly: boolean): GenerationTask[] {
  const { characterArt } = useBoundStore.getState();
  if (!canDraw() || !characterArt[persona.characterId]?.spriteImagePath) return [];
  return POSE_LEVELS.filter((level) => !barPose(persona.characterId, level)).map((level) => ({
    key: poseKey(persona.characterId, level),
    label: `${persona.displayName}, ${level === 'out' ? 'passed out' : level}`,
    run: async () => {
      if (quietly) await waitToDraw();
      await drawPose(persona, level);
    },
  }));
}

export const barVoices: Producer = {
  group: 'Lines at the bar',
  available: () => canWrite() || canVoice() || canDraw(),
  missing: () => {
    const { generatedAssets } = useBoundStore.getState();
    const waiting = pooledPersonas();
    const tasks: GenerationTask[] = [];
    // Who left the pool (she joined) doesn't sit at the bar again: her lines go.
    const keep = new Set([...waiting.map((p) => p.characterId), ...(seated ? [seated] : [])]);
    const gone = [...new Set(Object.keys(generatedAssets).filter((key) => /^bar(script|voice|pose):/.test(key)).map((key) => key.split(':')[1]))].filter((id) => !keep.has(id));
    if (gone.length) {
      tasks.push({
        key: `barlines:forget:${gone.join(',')}`,
        label: 'Tidying the bar',
        run: async () => {
          const { dropGeneratedAssets } = useBoundStore.getState();
          for (const prefix of gone.flatMap((id) => [scriptKey(id), `barvoice:${id}:`, `barpose:${id}:`])) {
            dropGeneratedAssets(prefix);
            await deleteGeneratedAssets(prefix);
          }
        },
      });
    }
    for (const persona of waiting) {
      tasks.push(...poseTasks(persona, true));
      if (!scriptOf(persona.characterId) && canWrite()) {
        // Her voice waits for her own words (without a language model, she says the generic ones).
        tasks.push({ key: scriptKey(persona.characterId), label: `${persona.displayName}'s lines at the bar`, run: () => writeScript(persona) });
        continue;
      }
      if (!canVoice()) continue;
      for (const slot of allSlots()) {
        if (!barLine(persona.characterId, slot).path) {
          tasks.push({ key: voiceKey(persona.characterId, slot), label: `${persona.displayName}, at the bar: "${lineText(persona.characterId, slot).slice(0, 40)}"`, run: async () => {
            await waitForQuiet();
            await voiceLine(persona, slot);
          } });
        }
      }
    }
    return tasks;
  },
};
