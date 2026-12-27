import { genderNote } from './gender';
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
import { asSaid, languageName, mostlyInLanguage, saidRules, saidShape, toSaid } from './immersion';
import type { Said } from './immersion';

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
 *
 * In a language subject (the active one) she speaks the language, at the
 * learner's level, each line with its reading and meaning. A script keeps
 * the language it is in, and is written again when it changes; the old one
 * is said until the new one is there.
 */

export type Tier = 'sober' | 'tipsy' | 'drunk';
export const TIERS: Tier[] = ['sober', 'tipsy', 'drunk'];

/** Her level from her meter. Pure. */
export const tierOf = (drunk: number): Tier => (drunk >= 70 ? 'drunk' : drunk >= 35 ? 'tipsy' : 'sober');

/** How each level sounds: the voice's direction, and how fast it plays. */
export const TIER_VOICE: Record<Tier, { delivery: string; pace: number }> = {
  sober: { delivery: 'Playful, teasing.', pace: 1 },
  tipsy: { delivery: 'Tipsy, giggly, bubbly.', pace: 1.06 },
  drunk: { delivery: 'Very drunk, giggling, slurring.', pace: 1.1 },
};

/** How a level asks the writer to write. */
const TIER_STYLE: Record<Tier, string> = {
  sober: 'sober, relaxed, teasing a little',
  tipsy: 'tipsy, giggly, chattier ("hehe")',
  drunk: 'drunk, happy and silly, slurring a word or two, maybe a "hic"',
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
  start: { when: 'the player sits down across from her; say hi and start the game', tiers: ['sober'], variants: 2 },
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
  chaser: { when: 'the drinks just got stronger', tiers: ['tipsy'], variants: 1 },
  lastOrders: { when: 'last round, no more tricks', tiers: ['drunk'], variants: 1 },
  youOut: { when: 'the player passed out: she won', tiers: ['drunk'], variants: 1 },
  herOut: { when: 'she is about to pass out: she lost, sleepily', tiers: ['drunk'], variants: 1 },
};

/** A line's place in the script: `moment.tier.n`. */
export const slotId = (moment: Moment, tier: Tier, n: number) => `${moment}.${tier}.${n}`;

/** Every line to plan and voice, in the order the duel needs them. Pure. */
export function allSlots(): string[] {
  return (Object.keys(MOMENTS) as Moment[]).flatMap((moment) =>
    MOMENTS[moment].tiers.flatMap((tier) => Array.from({ length: MOMENTS[moment].variants }, (_, n) => slotId(moment, tier, n))),
  );
}

/** For anyone without her own script (the house, or before it is written), in English. */
const GENERIC: Record<string, string> = {
  'start.sober.0': 'Oh, hey. Sit, sit. Pick one.',
  'start.sober.1': "You came! Okay, your pick.",
  'choose.sober.0': 'Then this one is mine.',
  'choose.sober.1': "I'll take... this one.",
  'choose.tipsy.0': 'Hehe, this one!',
  'choose.tipsy.1': 'Ooh, mine. Mine!',
  'choose.drunk.0': 'That one. No, this one. Hic.',
  'choose.drunk.1': 'Whichever. Cheers!',
  'youHit.sober.0': 'Oof. That one got you.',
  'youHit.sober.1': 'You okay? You went red.',
  'youHit.tipsy.0': 'Hehe, your face!',
  'youHit.tipsy.1': 'Ooh, that was a strong one.',
  'youHit.drunk.0': "Ahaha, you're wobbling!",
  'youHit.drunk.1': 'Hic. Welcome to my world.',
  'herHit.sober.0': 'Ugh. That was strong.',
  'herHit.sober.1': "I'm fine. Totally fine.",
  'herHit.tipsy.0': 'Whoa. Okay, hehe.',
  'herHit.tipsy.1': 'My cheeks are so warm.',
  'herHit.drunk.0': 'Hic! The room moved.',
  'herHit.drunk.1': 'Wooo. Again!',
  'bothSafe.sober.0': 'Nothing. Boring.',
  'bothSafe.sober.1': 'Sweet stuff. Go again.',
  'bothSafe.tipsy.0': 'Hehe, just juice.',
  'bothSafe.tipsy.1': "Still standing? Nice.",
  'bothSafe.drunk.0': 'Heeey, that was water!',
  'bothSafe.drunk.1': 'Nothing happened. Hehe.',
  'spared.sober.0': 'Huh. Lucky you.',
  'swap.sober.0': 'Hey! You swapped them!',
  'ward.sober.0': 'Water? Really?',
  'holds.drunk.0': "Nope. Not yet. Hic.",
  'cornered.tipsy.0': 'Oh no. That one, huh.',
  'peek.sober.0': 'Hey, no peeking.',
  'shuffle.tipsy.0': 'Shuffle time, hehe.',
  'chaser.tipsy.0': 'Ooh, stronger ones now.',
  'lastOrders.drunk.0': 'Last round! Hic.',
  'youOut.drunk.0': 'And down you go. Hehe, night.',
  'herOut.drunk.0': 'Okay... you win. Zzz.',
};

/** The same in Japanese, [as said, its reading in kana when it has kanji]; the meaning is the English one. */
const GENERIC_JA: Record<string, [string, string?]> = {
  'start.sober.0': ['あ、来たね。座って座って。選んで。', 'あ、きたね。すわってすわって。えらんで。'],
  'start.sober.1': ['来てくれたんだ！じゃあ、どうぞ。', 'きてくれたんだ！じゃあ、どうぞ。'],
  'choose.sober.0': ['じゃあ、これは私の。', 'じゃあ、これはわたしの。'],
  'choose.sober.1': ['私は…これにする。', 'わたしは…これにする。'],
  'choose.tipsy.0': ['えへへ、これ！'],
  'choose.tipsy.1': ['これ、私の！私のだよ！', 'これ、わたしの！わたしのだよ！'],
  'choose.drunk.0': ['あれ。ううん、これ。ひっく。'],
  'choose.drunk.1': ['どれでもいいや。かんぱーい！'],
  'youHit.sober.0': ['あらら、強いの引いたね。', 'あらら、つよいのひいたね。'],
  'youHit.sober.1': ['大丈夫？顔、赤いよ。', 'だいじょうぶ？かお、あかいよ。'],
  'youHit.tipsy.0': ['えへへ、その顔！', 'えへへ、そのかお！'],
  'youHit.tipsy.1': ['うわ、今の強かったね。', 'うわ、いまのつよかったね。'],
  'youHit.drunk.0': ['あはは、ふらふらしてる！'],
  'youHit.drunk.1': ['ひっく。こっちの世界へようこそ。', 'ひっく。こっちのせかいへようこそ。'],
  'herHit.sober.0': ['うっ。強い…', 'うっ。つよい…'],
  'herHit.sober.1': ['平気。全然平気。', 'へいき。ぜんぜんへいき。'],
  'herHit.tipsy.0': ['わあ。えへへ、だいじょうぶ。'],
  'herHit.tipsy.1': ['ほっぺが熱い…', 'ほっぺがあつい…'],
  'herHit.drunk.0': ['ひっく！部屋が回ってる！', 'ひっく！へやがまわってる！'],
  'herHit.drunk.1': ['いえーい。もう一杯！', 'いえーい。もういっぱい！'],
  'bothSafe.sober.0': ['何もなし。つまんない。', 'なにもなし。つまんない。'],
  'bothSafe.sober.1': ['甘いのだった。次いこう。', 'あまいのだった。つぎいこう。'],
  'bothSafe.tipsy.0': ['えへへ、ただのジュース。'],
  'bothSafe.tipsy.1': ['まだ立ってる？やるね。', 'まだたってる？やるね。'],
  'bothSafe.drunk.0': ['ねえー、今の水だったよ！', 'ねえー、いまのみずだったよ！'],
  'bothSafe.drunk.1': ['何も起きなかった。えへへ。', 'なにもおきなかった。えへへ。'],
  'spared.sober.0': ['へえ。運がいいね。', 'へえ。うんがいいね。'],
  'swap.sober.0': ['ちょっと！取り替えたでしょ！', 'ちょっと！とりかえたでしょ！'],
  'ward.sober.0': ['水？本当に？', 'みず？ほんとうに？'],
  'holds.drunk.0': ['まだ。まだだよ。ひっく。'],
  'cornered.tipsy.0': ['あ…それしかないか。'],
  'peek.sober.0': ['こら、のぞかないで。'],
  'shuffle.tipsy.0': ['シャッフルの時間、えへへ。', 'シャッフルのじかん、えへへ。'],
  'chaser.tipsy.0': ['わあ、ここから強くなるよ。', 'わあ、ここからつよくなるよ。'],
  'lastOrders.drunk.0': ['ラストオーダー！ひっく。'],
  'youOut.drunk.0': ['はい、おやすみ。えへへ。'],
  'herOut.drunk.0': ['もう…あなたの勝ち。ぐう…', 'もう…あなたのかち。ぐう…'],
};

/** The stand-in line for a slot, in a language if there are lines in it (Japanese), else in English. Pure. */
export function genericLine(slot: string, language: string): { said: Said; language: string } | null {
  const english = GENERIC[slot];
  if (!english) return null;
  const ja = language === 'ja' ? GENERIC_JA[slot] : undefined;
  if (!ja) return { said: { say: english }, language: '' };
  return { said: { say: ja[0], ...(ja[1] && { reading: ja[1] }), meaning: english }, language: 'ja' };
}

/** The language she speaks at the bar: the active subject's, '' (English) for one that isn't a language. */
export function barLanguage(): string {
  const { subjects, activeSubjectId } = useBoundStore.getState();
  return (subjects.find((s) => s.id === activeSubjectId) ?? subjects[0])?.language ?? '';
}

export interface BarLine {
  text: string;
  /** With its reading and meaning, in a language. */
  said: Said;
  /** The language it is in ('' for English). */
  language: string;
  /** Her voice for it, if made. */
  path?: string;
  seconds?: number;
}

/** How lines are voiced now: lines voiced another way are voiced again. 3: her voice and a short feeling. */
const VOICING = 3;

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

/** How scripts are written now: older ones are written again. 2: casual, short, natural. 3: in the language learned, with reading and meaning. */
const SCRIPT_VERSION = 3;

/** A script as saved: 3, `{v, language, lines}`; 2, a line of English per slot beside `_v`. */
type SavedScript = { v: number; language: string; lines: Record<string, unknown> } | Record<string, string | number>;

function savedScript(characterId: string): { v: number; language: string; lines: Record<string, unknown> } | null {
  const saved = readJson<SavedScript>(useBoundStore.getState().generatedAssets[scriptKey(characterId)]);
  if (!saved || typeof saved !== 'object') return null;
  if ('lines' in saved && saved.lines && typeof saved.lines === 'object') return { v: Number(saved.v), language: String(saved.language ?? ''), lines: saved.lines as Record<string, unknown> };
  // Before version 3: the lines, in English, beside `_v`.
  const { _v, ...lines } = saved as Record<string, string | number>;
  return { v: Number(_v), language: '', lines };
}

/** Whether her script is to be written again: the old way, or in another language than the one learned now. Pure. */
export function scriptOutdated(saved: { v: number; language: string } | null, language: string): boolean {
  return !saved || saved.v !== SCRIPT_VERSION || saved.language !== language;
}

/** Her script as it is to be said: written, and in the language learned now. Null if it is yet to be written (again). */
export function scriptOf(characterId: string): Record<string, Said> | null {
  const saved = savedScript(characterId);
  if (!saved || scriptOutdated(saved, barLanguage())) return null;
  return Object.fromEntries(Object.entries(saved.lines).flatMap(([slot, line]) => (asSaid(line) ? [[slot, asSaid(line)!]] : [])));
}

/**
 * What she says in a slot: her own line if written (an older script, the
 * old way or in another language, until the new one is), else the generic
 * one; with the language it is in.
 */
export function lineSaid(characterId: string | null, slot: string): { said: Said; language: string } {
  const saved = characterId ? savedScript(characterId) : null;
  const hers = saved && saved.v >= 2 ? asSaid(saved.lines[slot]) : null;
  if (hers) return { said: hers, language: saved!.language };
  return genericLine(slot, barLanguage()) ?? { said: { say: '' }, language: '' };
}

/** The text of a line: hers if written, else the generic one. */
export function lineText(characterId: string | null, slot: string): string {
  return lineSaid(characterId, slot).said.say;
}

/** A line with her voice, if it has been made for this text. */
export function barLine(characterId: string | null, slot: string): BarLine {
  const { said, language } = lineSaid(characterId, slot);
  const line = { text: said.say, said, language };
  if (!characterId) return line;
  const voiced = readJson<Voiced>(useBoundStore.getState().generatedAssets[voiceKey(characterId, slot)]);
  return voiced && voiced.text === said.say && voiced.v === VOICING ? { ...line, path: voiced.path, seconds: voiced.seconds } : line;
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
export function scriptPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'speechStyle'>, subject: { language: string; level: string } = { language: '', level: '' }): string {
  const code = subject.language;
  const slots = allSlots().map((slot) => {
    const [moment, tier] = slot.split('.') as [Moment, Tier];
    return `"${slot}": ${MOMENTS[moment].when}; she is ${TIER_STYLE[tier]}`;
  });
  return `${persona.displayName} is having drinks with the player at a bar: a little game, three glasses a round, one is strong. Write what she says, the way a real person talks over drinks with a friend: casual, natural, short. Not clever, not wordy, not nerdy, no big speeches or drama.
Her personality: ${persona.personality}
How she speaks: ${persona.speechStyle}

The drunker she gets, the happier and sillier, and her words show it (a giggle, a "hic", a slurred word) since they are said aloud.
${code ? `Each line: very short (about 8 words at most), in her own voice. Lines of the same moment must differ.\n${saidRules(code, subject.level)}` : 'Each line: at most 8 words, plain everyday English, in her own voice. Lines of the same moment must differ.'}

The lines (id: when it is said; her state):
${slots.join('\n')}

Reply with only JSON, ${code ? `one line per id: {"start.sober.0": ${saidShape(code)}, ...}` : 'one string per id: {"start.sober.0": "...", ...}'}`;
}

/**
 * Her script, cleaned: only known ids, short lines, in the language
 * (`language`, '' for English) with their reading and meaning. Empty if most
 * of it slipped into English. Pure.
 */
export function cleanScript(draft: unknown, language = ''): Record<string, Said> {
  const script: Record<string, Said> = {};
  if (!draft || typeof draft !== 'object') return script;
  const known = new Set(allSlots());
  const written: string[] = [];
  for (const [slot, raw] of Object.entries(draft as Record<string, unknown>)) {
    if (!known.has(slot)) continue;
    const text = typeof raw === 'string' ? raw : typeof (raw as Said | null)?.say === 'string' ? (raw as Said).say : '';
    if (text) written.push(text);
    const line = toSaid(raw, language, 91);
    if (line && line.say.length <= 90) script[slot] = line;
  }
  return mostlyInLanguage(written, language) ? script : {};
}

export async function writeScript(persona: CompanionPersona): Promise<void> {
  await waitForQuiet();
  const { subjects, activeSubjectId } = useBoundStore.getState();
  const subject = subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];
  const language = subject?.language ?? '';
  const reply = await askModel([{ role: 'system', content: scriptPrompt(persona, { language, level: subject?.level ?? '' }) + genderNote(persona) }, { role: 'user', content: 'Write them now, as JSON only.' }], [], language ? 6000 : 3000);
  const lines = cleanScript(parseModelJson(reply.content ?? ''), language);
  // A few missing ones are said in the generic words; most missing means it went wrong.
  if (Object.keys(lines).length < allSlots().length / 2) throw new Error(`The model wrote too few of her lines${language ? `, or not in ${languageName(language)}` : ''}`);
  await recordAsset(scriptKey(persona.characterId), JSON.stringify({ v: SCRIPT_VERSION, language, lines }));
}

/** One voicing at a time per line, shared by the background and a duel that needs it now. */
const voicing = new Map<string, Promise<void>>();

/** Voices a line of hers, if it isn't voiced for its current text. */
export function voiceLine(persona: CompanionPersona, slot: string): Promise<void> {
  const key = voiceKey(persona.characterId, slot);
  const running = voicing.get(key);
  if (running) return running;
  const job = (async () => {
    const line = barLine(persona.characterId, slot);
    if (!line.text || line.path) return;
    const lines = spokenLines(line.text, voiceForPersona(persona), line.language, TIER_VOICE[tierOfSlot(slot)].delivery);
    const [path, seconds] = await invoke<[string, number]>('render_speech_file', { lines });
    await recordAsset(key, JSON.stringify({ v: VOICING, text: line.text, path, seconds } satisfies Voiced));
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
