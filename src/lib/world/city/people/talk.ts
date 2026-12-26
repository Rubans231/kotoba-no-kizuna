import type { Phrase } from '../encounters';
import { line } from './lines';
import type { Said } from './lines';
import type { Persona } from './persona';
import type { PlaceKind } from './places';
import type { Person } from './town';

/**
 * Talking to someone in the city: what the player can say to them (the
 * choices depend on what they are dealing with), what they remember of the
 * player, and, for anything else the player types, the language model's
 * part: its prompt, in their character and situation, and its reply read
 * back into words and a change in what they do. Pure.
 */

/** What one of them remembers of the player. */
export interface Acquaintance {
  met: number;
  /** -3 (cold) to 3 (fond). */
  fondness: number;
  knowName: boolean;
  /** They gave the player their number: in the phone's contacts. */
  number?: boolean;
  /** Seconds spent near the player, all in all. */
  near?: number;
  helped: number;
  /** A few English words of what happened, the latest last. */
  notes: string[];
}

export const STRANGER: Acquaintance = { met: 0, fondness: 0, knowName: false, helped: 0, notes: [] };

export type Choice = 'yes' | 'no' | 'carry' | 'guide' | 'dontKnow' | 'give' | 'giveBack' | 'yours' | 'sorry' | 'pay' | 'dog' | 'hello' | 'doing' | 'name' | 'number' | 'part' | 'bye';

const SAID: Record<Choice, Said> = {
  yes: 'p_yes',
  no: 'p_no',
  carry: 'p_carry',
  guide: 'p_guide',
  dontKnow: 'p_dontKnow',
  give: 'p_gift',
  giveBack: 'p_here',
  yours: 'p_yours',
  sorry: 'p_sorry',
  pay: 'p_pay',
  number: 'p_number',
  part: 'p_part',
  dog: 'p_dog',
  hello: 'p_hello',
  doing: 'p_doing',
  name: 'p_name',
  bye: 'p_bye',
};

/** What the player says with a choice, in the language. Pure. */
export function playerLine(language: string, choice: Choice): Phrase {
  return line(language, SAID[choice], 0);
}

/** What the talk knows of the moment, besides the person. */
export interface TalkContext {
  /** What the player holds, and whose it is; rubbish isn't offered as a present. */
  holding: { kind: string; theirs: boolean; someoneElses: boolean; litter?: boolean } | null;
  /** How heavy what they carry is for them (1: as much as they can). */
  strain: number;
  /** They are lost or asking the way. */
  lookingFor: boolean;
  greeted: boolean;
  /** The player just bumped into them, hit them, or they came to tell them off. */
  wronged: boolean;
  hasDog: boolean;
  /** They walk with the player (shown the way, or hanging out). */
  following: boolean;
}

/** The choices for this person now, the most fitting first. Pure. */
export function choicesFor(person: Pick<Person, 'request'>, memory: Acquaintance, ctx: TalkContext): Choice[] {
  const choices: Choice[] = [];
  const r = person.request;
  // The police: sorry, the fine, or giving back what isn't theirs. Nothing else.
  if (r?.kind === 'police') return ctx.holding?.someoneElses ? ['giveBack', 'sorry', 'pay'] : ['sorry', 'pay'];
  if (r && r.kind !== 'scold' && r.kind !== 'regular' && r.kind !== 'say') {
    if (r.kind === 'back' || r.kind === 'yours') choices.push(ctx.holding?.theirs || r.kind === 'yours' ? 'giveBack' : 'no');
    else if (r.kind === 'way') choices.push('guide', 'dontKnow');
    else if (r.kind === 'thing') choices.push(ctx.holding ? 'give' : 'no');
    else if (r.kind === 'carry') choices.push('yes', 'no');
    // A chat, or a regular's hello: answered with a hello.
    else if (!ctx.greeted) choices.push('hello');
  } else {
    if (ctx.lookingFor) choices.push('guide', 'dontKnow');
    if (ctx.strain > 0.75 && !ctx.holding) choices.push('carry');
  }
  // Walking with the player: they can be let go (the way shown no more, the hang-out over).
  if (ctx.following) choices.push('part');
  if (ctx.wronged || r?.kind === 'scold') choices.push('sorry');
  if (ctx.holding && !choices.includes('give') && !choices.includes('giveBack') && (ctx.holding.theirs || ctx.holding.someoneElses || !ctx.holding.litter)) choices.push(ctx.holding.theirs ? 'giveBack' : ctx.holding.someoneElses ? 'yours' : 'give');
  if (ctx.hasDog) choices.push('dog');
  if (!ctx.greeted && !r) choices.push('hello');
  choices.push('doing');
  if (!memory.knowName) choices.push('name');
  else if (!memory.number) choices.push('number');
  choices.push('bye');
  return [...new Set(choices)];
}

/** How they open when stopped: busy, wary, glad to see the player again... Pure. */
export function opening(language: string, person: Pick<Person, 'persona' | 'request'> & { errandWhy?: string }, opinion: number, met: boolean): { phrase: Phrase; busy: boolean } {
  const { traits, seed } = person.persona;
  const late = person.errandWhy === 'doing_work' || person.errandWhy === 'doing_deliver' || person.errandWhy === 'doing_bus';
  if (late && traits.hurry > 0.72 && opinion < 2) return { phrase: line(language, 'busy', Math.floor(seed * 2)), busy: true };
  if (opinion <= -2) return { phrase: line(language, 'wary', 0), busy: traits.trust < 0.4 };
  if (met && opinion >= 0) return { phrase: line(language, 'again', Math.floor(seed * 2)), busy: false };
  if (traits.trust < 0.3 && opinion <= 0) return { phrase: line(language, 'wary', 0), busy: false };
  return { phrase: line(language, 'greet', traits.warmth > 0.7 || person.persona.age < 25 ? 2 : Math.floor(seed * 2)), busy: false };
}

/** Their answer to being offered help. Pure. */
export function helpReply(language: string, answer: { yes: boolean; why: 'wary' | 'proud' | 'hurry' }, seed: number): Phrase {
  if (answer.yes) return line(language, 'accept', Math.floor(seed * 2));
  return line(language, answer.why === 'wary' ? 'declineWary' : answer.why === 'proud' ? 'declineProud' : 'declineHurry', 0);
}

/** Will they give the player their number? Easier the more they know and like them, and the more time they've spent around them. Pure. */
export function willGiveNumber(persona: Persona, memory: Acquaintance, opinion: number): boolean {
  const { trust, warmth, chatty } = persona.traits;
  const score = opinion * 0.35 + Math.min(5, memory.met) * 0.15 + Math.min(3, memory.helped) * 0.35 + Math.min(1, (memory.near ?? 0) / 600) * 0.5 + trust * 0.4 + warmth * 0.2 + chatty * 0.1 - 0.9;
  return score > (persona.seed - 0.5) * 0.3;
}

/** Their name, said by them. Pure. */
export function nameReply(language: string, persona: Persona): Phrase {
  const name = { say: persona.name.say, reading: persona.name.reading, meaning: persona.name.latin };
  return line(language, 'name', persona.traits.warmth > 0.5 ? 1 : 0, { name });
}

// --- The language model's part. --------------------------------------------

export type ModelAction = 'none' | 'accept_help' | 'decline_help' | 'follow' | 'stop_follow' | 'go' | 'ask_way' | 'sit' | 'leave' | 'tell_name' | 'give_number' | 'give' | 'take' | 'drop';
const ACTIONS: ModelAction[] = ['none', 'accept_help', 'decline_help', 'follow', 'stop_follow', 'go', 'ask_way', 'sit', 'leave', 'tell_name', 'give_number', 'give', 'take', 'drop'];
/** Where "go" may send them, and the place it is. */
const GOING: Record<string, PlaceKind> = { cafe: 'cafe', food: 'food', shop: 'shop', vending: 'vending', bench: 'bench', park: 'park', stop: 'stop', home: 'door', square: 'square', kiosk: 'kiosk' };

export interface ModelReply {
  phrase: Phrase;
  action: ModelAction;
  place: PlaceKind | null;
  feeling: -1 | 0 | 1;
  note: string;
}

/** What they are doing, in English, for the prompt. */
const DOING_EN: Record<string, string> = {
  doing_home: 'walking home',
  doing_work: 'on your way to work',
  doing_school: 'on your way to class',
  doing_thirst: 'going to get a drink',
  doing_hunger: 'going to get something to eat',
  doing_rest: 'taking a rest',
  doing_shop: 'doing some shopping',
  doing_social: 'out with a friend',
  doing_dog: 'walking your dog',
  doing_deliver: 'delivering a parcel, and busy',
  doing_sightsee: 'sightseeing',
  doing_jog: 'out jogging',
  doing_sweep: 'sweeping the street (it is your job)',
  doing_bus: 'waiting for the bus',
  doing_car: 'taking two heavy suitcases to your car, struggling',
  doing_pickup: 'picking up the shopping you just dropped on the pavement',
  doing_lost: 'lost, looking for somewhere',
};

export interface PromptFacts {
  persona: Persona;
  memory: Acquaintance;
  /** A doing_* key. */
  doing: string;
  /** Somewhere they look for, if lost. */
  goal: string | null;
  languageName: string;
  /** Speaks English: the subject isn't a language. */
  english: boolean;
  /** The subject, for what an everyday person might know or say about it. */
  subject: string;
  /** A few words the player is learning, to use if they fit. */
  words: string[];
  placeName: string | null;
  /** What they hold, and what the player holds, in English. */
  theyHold: string[];
  playerHolds: string | null;
  /** What they came to the player for, in English, if they did. */
  wants: string | null;
  /** What the player did lately that they saw or lived (in English). */
  recent: string[];
}

/** The system prompt: who they are, what they are doing, and the reply's shape. Pure. */
export function personPrompt(f: PromptFacts): string {
  const p = f.persona;
  const fond = f.memory.fondness >= 2 ? 'you like them' : f.memory.fondness <= -2 ? 'you find them annoying' : f.memory.fondness > 0 ? 'you find them nice' : 'they are a stranger to you';
  const lang = f.english ? 'English' : f.languageName;
  return [
    `You are ${p.name.latin}${p.name.say !== p.name.latin ? ` (${p.name.say})` : ''}, a ${p.age}-year-old ${p.gender === 'f' ? 'woman' : 'man'} in a city: ${p.life}. You are ${p.temper}.`,
    `Right now you are ${DOING_EN[f.doing] ?? 'going about your day'}${f.goal ? `, looking for ${f.goal}` : ''}${f.placeName ? ` (${f.placeName})` : ''}. The player, a young person you don't know well, has stopped you to talk.`,
    f.memory.met > 0 ? `You have met them ${f.memory.met} time(s) before; ${fond}.${f.memory.notes.length ? ` You remember: ${f.memory.notes.join('; ')}.` : ''}${f.memory.knowName ? '' : ' You have not told them your name.'}${f.memory.number ? ' They have your phone number.' : ''}` : 'You have never met them.',
    `The player is learning ${lang}${f.subject ? ` (their subject: ${f.subject})` : ''}. Answer ONLY in ${lang}: one or two short, natural, everyday sentences, as a real person would, in your character. Simple words. Never explain grammar, never act like a teacher.`,
    `You hold: ${f.theyHold.length ? f.theyHold.join(', ') : 'nothing'}. The player holds: ${f.playerHolds ?? 'nothing'}.`,
    f.wants ? `You came up to the player because ${f.wants}.` : '',
    f.recent.length ? `What you saw of the player just now: ${f.recent.join('; ')}.` : '',
    f.words.length ? `If it fits naturally, you may use one of these words: ${f.words.join(', ')}.` : '',
    'You are a real person with your own day: you may say no, be busy, be wary of strangers or warm to them, and what the player says may change what you do.',
    'Reply with JSON only, no other text:',
    `{"say": "your words in ${lang}", "reading": "${f.languageName === 'Japanese' ? 'the same in hiragana' : f.languageName === 'Chinese' ? 'the same in pinyin' : ''}", "meaning": "the English translation", "action": "none | accept_help | decline_help | follow | stop_follow | go | ask_way | sit | leave | tell_name | give_number | give | take | drop", "place": "for go and ask_way: cafe | food | shop | vending | bench | park | stop | home | square | kiosk", "feeling": "warmer | same | cooler", "note": "a few English words to remember about this"}`,
    'action: accept_help or decline_help if they offer to carry something for you or show you the way; follow if you decide to walk with them; stop_follow if you stop walking with them (they tell you to go, or you part); go if you decide to go somewhere else (with place); ask_way if you want to go somewhere and ask the player to show you the way there (with place: e.g. they ask where you want to go, and you say a café); sit to sit down on a bench; leave to end the conversation and walk on; tell_name if you tell them your name; give_number if you give them your phone number (only if you know and like them enough: strangers and the wary do not); give to hand them what you hold; take to accept what they hold out to you; drop to put down what you hold; otherwise none. Do only what a real person would.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The model's reply read back; null if it made no sense. Pure. */
export function readReply(raw: unknown): ModelReply | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const say = text(r.say);
  if (!say || say.length > 300) return null;
  const action = ACTIONS.includes(text(r.action) as ModelAction) ? (text(r.action) as ModelAction) : 'none';
  const place = GOING[text(r.place).toLowerCase()] ?? null;
  const feeling = text(r.feeling) === 'warmer' ? 1 : text(r.feeling) === 'cooler' ? -1 : 0;
  const reading = text(r.reading);
  return {
    phrase: { say, reading: reading && reading !== say ? reading : undefined, meaning: text(r.meaning) || say },
    action: (action === 'go' || action === 'ask_way') && !place ? 'none' : action,
    place: action === 'go' || action === 'ask_way' ? place : null,
    feeling,
    note: text(r.note).slice(0, 80),
  };
}

/** What they remember after a conversation. Pure. */
export function remember(memory: Acquaintance, change: { fondness?: number; knowName?: boolean; helped?: boolean; note?: string; met?: boolean; number?: boolean; near?: number }): Acquaintance {
  return {
    ...(memory.number || change.number ? { number: true } : {}),
    ...(memory.near || change.near ? { near: (memory.near ?? 0) + (change.near ?? 0) } : {}),
    met: memory.met + (change.met ? 1 : 0),
    fondness: Math.max(-3, Math.min(3, memory.fondness + (change.fondness ?? 0))),
    knowName: memory.knowName || !!change.knowName,
    helped: memory.helped + (change.helped ? 1 : 0),
    notes: change.note ? [...memory.notes, change.note].slice(-5) : memory.notes,
  };
}
