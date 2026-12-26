import { hashText, random } from '../random';
import type { Phrase } from './encounters';
import { ROAD, SIZE, STREETS } from './plan';
import type { Acquaintance } from './people/talk';

/**
 * The player's phone in the city, its rules: what a cab costs and where it
 * stops, who is in the contacts, who picks up, what they say on the phone
 * and in their texts (in the language, with the reading and the meaning),
 * and what the language model is asked on a call. Pure.
 */

// --- The cab. ----------------------------------------------------------------

/** A cab's fare in shards: a flag fall, then by the distance. Pure. */
export function cabFare(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return 4 + Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 60);
}

/** The train's fare in shards, any station to any other. */
export const TRAIN_FARE = 3;

/** From the middle of a street to the middle of the lane by the kerb. */
const LANE = ROAD / 2 - 0.85;
/** Not in a crossing. */
const CLEAR_OF_CROSSING = 15;

/**
 * Where a car pulls up at the kerb nearest to (x, z), on the side of the
 * street the player is on, facing the way the traffic goes there (on the
 * right): `turn` 0 is south (+z). Pure.
 */
export function kerbNear(x: number, z: number): { x: number; z: number; turn: number } {
  const near = (v: number) => STREETS.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), STREETS[0]);
  const sx = near(x);
  const sz = near(z);
  const awayFromCrossing = (along: number, cross: number) => {
    const d = along - cross;
    if (Math.abs(d) >= CLEAR_OF_CROSSING) return along;
    return cross + (d < 0 ? -CLEAR_OF_CROSSING : CLEAR_OF_CROSSING);
  };
  const limit = SIZE / 2 - 10;
  const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
  if (Math.abs(x - sx) <= Math.abs(z - sz)) {
    // A street from north to south.
    const side = Math.sign(x - sx) || 1;
    const along = clamp(awayFromCrossing(z, near(z)));
    return { x: sx + side * LANE, z: along, turn: side < 0 ? 0 : Math.PI };
  }
  const side = Math.sign(z - sz) || 1;
  const along = clamp(awayFromCrossing(x, near(x)));
  return { x: along, z: sz + side * LANE, turn: (side * Math.PI) / 2 };
}

// --- Contacts. ---------------------------------------------------------------

export interface Contact {
  /** "c:<instanceId>" for a companion, "p:<number>" for someone of the town. */
  key: string;
  kind: 'companion' | 'person';
  name: string;
  /** Their name in the language, if it is written otherwise. */
  native?: string;
  /** Someone of the town, by their number. */
  person?: number;
  /** A companion's instance. */
  instance?: string;
  fondness: number;
}

/**
 * The people of the town in the contacts: those who gave the player their
 * number (`memory[id].number`), the fondest first; by name once the player
 * knows it, otherwise as `describe` says (“a young man in a hurry”). Pure.
 */
export function townContacts<P extends { persona: { name: { latin: string; say: string } } }>(memory: Record<number, Acquaintance>, people: readonly P[], describe: (person: P) => string): Contact[] {
  return Object.entries(memory)
    .map(([id, m]) => ({ id: Number(id), m }))
    .filter(({ id, m }) => m.number === true && people[id])
    .sort((a, b) => b.m.fondness - a.m.fondness || a.id - b.id)
    .map(({ id, m }) => {
      const person = people[id];
      const { latin, say } = person.persona.name;
      const name = m.knowName ? latin : describe(person).replace(/^./, (c) => c.toUpperCase());
      return { key: `p:${id}`, kind: 'person' as const, name, native: m.knowName && say !== latin ? say : undefined, person: id, fondness: m.fondness };
    });
}

/** The companions in the contacts. Pure. */
export function companionContacts(companions: readonly { instanceId: string; name: string }[]): Contact[] {
  return companions.map((c) => ({ key: `c:${c.instanceId}`, kind: 'companion', name: c.name, instance: c.instanceId, fondness: 3 }));
}

/**
 * Does someone pick up? `busy` from 0 (free) to 1 (at work, asleep); the
 * fonder of the player, the likelier. `roll` is a random 0 to 1. Pure.
 */
export function picksUp(busy: number, fondness: number, roll: number): boolean {
  const chance = Math.max(0.1, Math.min(0.95, 0.8 - busy * 0.55 + fondness * 0.05));
  return roll < chance;
}

/** How busy someone of the town is, by what they are doing (lines.ts's Doing). */
export function busyWith(doing: string): number {
  if (doing === 'doing_work' || doing === 'doing_school') return 0.75;
  if (doing === 'doing_lost' || doing === 'doing_pickup') return 0.6;
  if (doing === 'doing_home' || doing === 'doing_shop') return 0.35;
  return 0.15;
}

/** How busy a companion is at this time of day: late at night she's asleep. */
export function busyAt(hour: number): number {
  if (hour >= 1 && hour < 7) return 0.9;
  if (hour >= 9 && hour < 17) return 0.4;
  return 0.15;
}

// --- What is said on the phone. -----------------------------------------------

export type PhoneLine = 'hello' | 'accept' | 'decline' | 'arrived' | 'bye' | 'invite' | 'cafe' | 'park' | 'together' | 'text_coffee' | 'text_free' | 'text_thanks' | 'text_park';

type Lines = Record<PhoneLine, [string, string?]>;
const EN: Record<PhoneLine, string> = {
  hello: 'Hello?',
  accept: 'Sure! I’ll come over now.',
  decline: 'Sorry, I’m a bit busy right now.',
  arrived: 'Sorry to keep you waiting!',
  bye: 'Bye, see you!',
  invite: 'Do you want to meet up now?',
  cafe: 'Shall we go to a café?',
  park: 'Let’s take a walk in the park.',
  together: 'This is nice. I’m glad we came.',
  text_coffee: 'Want to get coffee?',
  text_free: 'Are you free today?',
  text_thanks: 'Thanks for the other day!',
  text_park: 'Let’s meet at the park.',
};
const LINES: Record<string, Lines> = {
  ja: {
    hello: ['もしもし？'],
    accept: ['いいよ！今から行くね。', 'いいよ！いまからいくね。'],
    decline: ['ごめん、今ちょっと忙しいの。', 'ごめん、いまちょっといそがしいの。'],
    arrived: ['お待たせ！', 'おまたせ！'],
    bye: ['じゃあね、またね！'],
    invite: ['今から会わない？', 'いまからあわない？'],
    cafe: ['カフェに行こうか。', 'かふぇにいこうか。'],
    park: ['公園を散歩しよう。', 'こうえんをさんぽしよう。'],
    together: ['楽しいね。来てよかった。', 'たのしいね。きてよかった。'],
    text_coffee: ['コーヒーでも飲まない？', 'こーひーでものまない？'],
    text_free: ['今日ひま？', 'きょうひま？'],
    text_thanks: ['この間はありがとう！', 'このあいだはありがとう！'],
    text_park: ['公園で会おうよ。', 'こうえんであおうよ。'],
  },
  zh: {
    hello: ['喂？', 'wéi?'],
    accept: ['好啊！我现在就过去。', 'hǎo a! wǒ xiànzài jiù guòqù.'],
    decline: ['不好意思，我现在有点忙。', 'bù hǎoyìsi, wǒ xiànzài yǒudiǎn máng.'],
    arrived: ['让你久等了！', 'ràng nǐ jiǔ děng le!'],
    bye: ['拜拜，回头见！', 'bàibai, huítóu jiàn!'],
    invite: ['现在要不要见面？', 'xiànzài yào bu yào jiànmiàn?'],
    cafe: ['我们去咖啡馆吧。', 'wǒmen qù kāfēiguǎn ba.'],
    park: ['去公园散散步吧。', 'qù gōngyuán sànsan bù ba.'],
    together: ['真开心，来对了。', 'zhēn kāixīn, lái duì le.'],
    text_coffee: ['一起喝杯咖啡吗？', 'yìqǐ hē bēi kāfēi ma?'],
    text_free: ['今天有空吗？', 'jīntiān yǒu kòng ma?'],
    text_thanks: ['上次谢谢你！', 'shàng cì xièxie nǐ!'],
    text_park: ['在公园见吧。', 'zài gōngyuán jiàn ba.'],
  },
  ko: {
    hello: ['여보세요?'],
    accept: ['좋아! 지금 갈게.'],
    decline: ['미안, 지금 좀 바빠.'],
    arrived: ['기다렸지!'],
    bye: ['안녕, 또 봐!'],
    invite: ['지금 만날래?'],
    cafe: ['카페에 갈까?'],
    park: ['공원에서 산책하자.'],
    together: ['즐겁다. 오길 잘했어.'],
    text_coffee: ['커피 한잔할래?'],
    text_free: ['오늘 시간 있어?'],
    text_thanks: ['지난번에 고마웠어!'],
    text_park: ['공원에서 만나자.'],
  },
  es: {
    hello: ['¿Diga?'],
    accept: ['¡Claro! Voy para allá.'],
    decline: ['Lo siento, ahora estoy un poco ocupado.'],
    arrived: ['¡Perdona la espera!'],
    bye: ['¡Adiós, hasta luego!'],
    invite: ['¿Quedamos ahora?'],
    cafe: ['¿Vamos a un café?'],
    park: ['Demos un paseo por el parque.'],
    together: ['Qué bien se está. Me alegro de haber venido.'],
    text_coffee: ['¿Tomamos un café?'],
    text_free: ['¿Estás libre hoy?'],
    text_thanks: ['¡Gracias por lo del otro día!'],
    text_park: ['Nos vemos en el parque.'],
  },
  fr: {
    hello: ['Allô ?'],
    accept: ['Bien sûr ! J’arrive.'],
    decline: ['Désolé, je suis un peu occupé là.'],
    arrived: ['Désolé de t’avoir fait attendre !'],
    bye: ['Salut, à plus !'],
    invite: ['On se voit maintenant ?'],
    cafe: ['On va dans un café ?'],
    park: ['Allons nous promener au parc.'],
    together: ['C’est sympa. Je suis content d’être venu.'],
    text_coffee: ['On prend un café ?'],
    text_free: ['Tu es libre aujourd’hui ?'],
    text_thanks: ['Merci pour l’autre jour !'],
    text_park: ['Rendez-vous au parc.'],
  },
  de: {
    hello: ['Hallo?'],
    accept: ['Klar! Ich komme sofort.'],
    decline: ['Tut mir leid, ich bin gerade beschäftigt.'],
    arrived: ['Entschuldige die Wartezeit!'],
    bye: ['Tschüss, bis bald!'],
    invite: ['Wollen wir uns jetzt treffen?'],
    cafe: ['Gehen wir in ein Café?'],
    park: ['Lass uns im Park spazieren gehen.'],
    together: ['Schön hier. Gut, dass wir gekommen sind.'],
    text_coffee: ['Kaffee trinken?'],
    text_free: ['Hast du heute Zeit?'],
    text_thanks: ['Danke für neulich!'],
    text_park: ['Treffen wir uns im Park.'],
  },
};

/** A line of the phone's, in the language. Pure. */
export function phoneLine(language: string, what: PhoneLine): Phrase {
  const line = LINES[language]?.[what];
  if (!line) return { say: EN[what], meaning: EN[what] };
  return { say: line[0], reading: line[1], meaning: EN[what] };
}

// --- Messages. ---------------------------------------------------------------

export interface Message {
  from: Contact;
  phrase: Phrase;
  /** Answering yes asks them to come. */
  invite: boolean;
}

const TEXTS: { line: PhoneLine; invite: boolean }[] = [
  { line: 'text_coffee', invite: true },
  { line: 'text_free', invite: true },
  { line: 'text_thanks', invite: false },
  { line: 'text_park', invite: true },
];

/** Today's texts from the contacts: a few, the same all day. `day`: days since 1970. Pure. */
export function messagesFor(contacts: Contact[], day: number, language: string, most = 3): Message[] {
  const out: Message[] = [];
  for (const from of contacts) {
    const next = random(hashText(`${from.key}:${day}`));
    if (next() > 0.45) continue;
    const text = TEXTS[Math.floor(next() * TEXTS.length)];
    out.push({ from, phrase: phoneLine(language, text.line), invite: text.invite });
    if (out.length >= most) break;
  }
  return out;
}

// --- A call, with the language model. ------------------------------------------

export interface CallFacts {
  name: string;
  /** Who they are: a town person's life and temper, a companion's personality and way of speaking. */
  about: string;
  /** What they are doing now, in English. */
  doing: string;
  /** What they remember of the player. */
  memory: string;
  languageName: string;
  english: boolean;
  subject: string;
  /** Together somewhere (a café, the park), not on the phone. */
  together: string | null;
}

export type CallAction = 'none' | 'come' | 'decline' | 'bye';

/** The system prompt of a call (or of a chat together at a café). Pure. */
export function callPrompt(f: CallFacts): string {
  const lang = f.english ? 'English' : f.languageName;
  return [
    `You are ${f.name}. ${f.about}`,
    f.together
      ? `You and the player are spending time together at ${f.together}. Right now you are ${f.doing}.`
      : `Right now you are ${f.doing}. The player is calling you on the phone; you picked up. It is a phone call: you can't see each other.`,
    f.memory,
    `The player is learning ${lang}${f.subject ? ` (their subject: ${f.subject})` : ''}. Answer ONLY in ${lang}: one or two short, natural, everyday sentences, as a real person would on the phone, in your character. Simple words. Never explain grammar, never act like a teacher.`,
    'Reply with JSON only, no other text:',
    `{"say": "your words in ${lang}", "reading": "${f.languageName === 'Japanese' ? 'the same in hiragana' : f.languageName === 'Chinese' ? 'the same in pinyin' : ''}", "meaning": "the English translation", "action": "none | come | decline | bye"}`,
    f.together
      ? 'action: bye if you say goodbye and leave; otherwise none.'
      : 'action: come if you agree to come and meet the player now; decline if they ask you to meet and you can\'t; bye if you end the call; otherwise none.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** The model's reply on a call, read back; null if it made no sense. Pure. */
export function readCall(raw: unknown): { phrase: Phrase; action: CallAction } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const say = text(r.say);
  if (!say || say.length > 300) return null;
  const reading = text(r.reading);
  const action = (['come', 'decline', 'bye'] as const).find((a) => a === text(r.action).toLowerCase()) ?? 'none';
  return { phrase: { say, reading: reading && reading !== say ? reading : undefined, meaning: text(r.meaning) || say }, action };
}
