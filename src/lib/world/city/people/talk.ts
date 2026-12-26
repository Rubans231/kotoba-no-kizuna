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
  helped: number;
  /** A few English words of what happened, the latest last. */
  notes: string[];
}

export const STRANGER: Acquaintance = { met: 0, fondness: 0, knowName: false, helped: 0, notes: [] };

export type Choice = 'hello' | 'help' | 'insist' | 'guide' | 'dontKnow' | 'drink' | 'doing' | 'name' | 'bye';

const SAID: Record<Choice, Said> = {
  hello: 'p_hello',
  help: 'p_help',
  insist: 'p_insist',
  guide: 'p_guide',
  dontKnow: 'p_dontKnow',
  drink: 'p_drink',
  doing: 'p_doing',
  name: 'p_name',
  bye: 'p_bye',
};

/** What the player says with a choice, in the language. Pure. */
export function playerLine(language: string, choice: Choice): Phrase {
  return line(language, SAID[choice], 0);
}

/** The choices for this person now, the most fitting first. Pure. */
export function choicesFor(person: Person, memory: Acquaintance, options: { hasDrink: boolean; greeted: boolean }): Choice[] {
  const choices: Choice[] = [];
  const s = person.situation;
  if (s?.kind === 'luggage' && (s.help === 'none' || s.help === 'declined') && s.asked < 3) choices.push(s.help === 'declined' ? 'insist' : 'help');
  if (s?.kind === 'spill' && s.items.length && s.asked < 2) choices.push(s.declined ? 'insist' : 'help');
  if (s?.kind === 'lost' && !s.guided && s.asked < 3) choices.push(s.declined ? 'insist' : 'guide', 'dontKnow');
  if (options.hasDrink) choices.push('drink');
  if (!options.greeted) choices.push('hello');
  choices.push('doing');
  if (!memory.knowName) choices.push('name');
  choices.push('bye');
  return choices;
}

/** How they open: busy, wary, glad to see the player again, asking the way... Pure. */
export function opening(language: string, person: Person, memory: Acquaintance, goal: Phrase | null): { phrase: Phrase; busy: boolean } {
  const { traits, seed } = person.persona;
  const s = person.situation;
  if (s?.kind === 'lost' && !s.guided && goal) return { phrase: line(language, 'lostAsk', 0, { place: goal }), busy: false };
  const late = person.errand?.why === 'doing_work' || person.errand?.why === 'doing_deliver' || person.errand?.why === 'doing_bus';
  if (!s && late && traits.hurry > 0.72 && memory.fondness < 2) return { phrase: line(language, 'busy', Math.floor(seed * 2)), busy: true };
  if (memory.met > 0 && memory.fondness >= 0) return { phrase: line(language, 'again', Math.floor(seed * 2)), busy: false };
  if (traits.trust < 0.3 && memory.fondness <= 0) return { phrase: line(language, 'wary', 0), busy: false };
  return { phrase: line(language, 'greet', traits.warmth > 0.7 || person.persona.age < 25 ? 2 : Math.floor(seed * 2)), busy: false };
}

/** Their answer to being offered help. Pure. */
export function helpReply(language: string, answer: { yes: boolean; why: 'wary' | 'proud' | 'hurry' }, seed: number): Phrase {
  if (answer.yes) return line(language, 'accept', Math.floor(seed * 2));
  return line(language, answer.why === 'wary' ? 'declineWary' : answer.why === 'proud' ? 'declineProud' : 'declineHurry', 0);
}

/** Their name, said by them. Pure. */
export function nameReply(language: string, persona: Persona): Phrase {
  const name = { say: persona.name.say, reading: persona.name.reading, meaning: persona.name.latin };
  return line(language, 'name', persona.traits.warmth > 0.5 ? 1 : 0, { name });
}

// --- The language model's part. --------------------------------------------

export type ModelAction = 'none' | 'accept_help' | 'decline_help' | 'follow' | 'go' | 'sit' | 'leave' | 'tell_name';
const ACTIONS: ModelAction[] = ['none', 'accept_help', 'decline_help', 'follow', 'go', 'sit', 'leave', 'tell_name'];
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
}

/** The system prompt: who they are, what they are doing, and the reply's shape. Pure. */
export function personPrompt(f: PromptFacts): string {
  const p = f.persona;
  const fond = f.memory.fondness >= 2 ? 'you like them' : f.memory.fondness <= -2 ? 'you find them annoying' : f.memory.fondness > 0 ? 'you find them nice' : 'they are a stranger to you';
  const lang = f.english ? 'English' : f.languageName;
  return [
    `You are ${p.name.latin}${p.name.say !== p.name.latin ? ` (${p.name.say})` : ''}, a ${p.age}-year-old ${p.gender === 'f' ? 'woman' : 'man'} in a city: ${p.life}. You are ${p.temper}.`,
    `Right now you are ${DOING_EN[f.doing] ?? 'going about your day'}${f.goal ? `, looking for ${f.goal}` : ''}${f.placeName ? ` (${f.placeName})` : ''}. The player, a young person you don't know well, has stopped you to talk.`,
    f.memory.met > 0 ? `You have met them ${f.memory.met} time(s) before; ${fond}.${f.memory.notes.length ? ` You remember: ${f.memory.notes.join('; ')}.` : ''}${f.memory.knowName ? '' : ' You have not told them your name.'}` : 'You have never met them.',
    `The player is learning ${lang}${f.subject ? ` (their subject: ${f.subject})` : ''}. Answer ONLY in ${lang}: one or two short, natural, everyday sentences, as a real person would, in your character. Simple words. Never explain grammar, never act like a teacher.`,
    f.words.length ? `If it fits naturally, you may use one of these words: ${f.words.join(', ')}.` : '',
    'You are a real person with your own day: you may say no, be busy, be wary of strangers or warm to them, and what the player says may change what you do.',
    'Reply with JSON only, no other text:',
    `{"say": "your words in ${lang}", "reading": "${f.languageName === 'Japanese' ? 'the same in hiragana' : f.languageName === 'Chinese' ? 'the same in pinyin' : ''}", "meaning": "the English translation", "action": "none | accept_help | decline_help | follow | go | sit | leave | tell_name", "place": "for go only: cafe | food | shop | vending | bench | park | stop | home | square | kiosk", "feeling": "warmer | same | cooler", "note": "a few English words to remember about this"}`,
    'action: accept_help or decline_help if they offer to help you; follow if you decide to walk with them; go if you decide to go somewhere else (with place); sit to sit down on a bench; leave to end the conversation and walk on; tell_name if you tell them your name; otherwise none.',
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
    action: action === 'go' && !place ? 'none' : action,
    place: action === 'go' ? place : null,
    feeling,
    note: text(r.note).slice(0, 80),
  };
}

/** What they remember after a conversation. Pure. */
export function remember(memory: Acquaintance, change: { fondness?: number; knowName?: boolean; helped?: boolean; note?: string; met?: boolean }): Acquaintance {
  return {
    met: memory.met + (change.met ? 1 : 0),
    fondness: Math.max(-3, Math.min(3, memory.fondness + (change.fondness ?? 0))),
    knowName: memory.knowName || !!change.knowName,
    helped: memory.helped + (change.helped ? 1 : 0),
    notes: change.note ? [...memory.notes, change.note].slice(-5) : memory.notes,
  };
}
