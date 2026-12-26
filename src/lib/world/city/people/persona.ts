import { hashText, pickWeighted, random } from '../../random';

/**
 * Who lives in the city: each passer-by is someone, made from the city's
 * seed and their number. A kind of life (an office worker, a student, an old
 * man with his dog...), a name in the language of the place, an age, a
 * temper, a voice and a look. Pure: the same seed gives the same people.
 */

export type Kind =
  | 'office'
  | 'student'
  | 'elder'
  | 'parent'
  | 'child'
  | 'dogwalker'
  | 'courier'
  | 'tourist'
  | 'traveller'
  | 'shopper'
  | 'jogger'
  | 'friend'
  | 'cleaner'
  | 'officer';

/** What they have with them. */
export type Carried = 'bag' | 'briefcase' | 'backpack' | 'parcel' | 'broom' | 'suitcase' | 'cane' | null;

/** From 0 to 1. */
export interface Traits {
  /** Kind, open: smiles, chats, thanks warmly. */
  warmth: number;
  /** Easy with strangers; low is wary. */
  trust: number;
  /** Would rather manage by themselves. */
  pride: number;
  /** Likes to talk, on the phone too. */
  chatty: number;
  /** Always late. */
  hurry: number;
  /** Puts rubbish in a bin, picks things up; low drops it where they stand. */
  tidy: number;
}

export interface Look {
  coat: string;
  trousers: string;
  hair: string;
  /** Multiplies the skin's colour. */
  skin: string;
  longHair: boolean;
  skirt: boolean;
  cap: string | null;
  /** Their height against a grown-up's. */
  size: number;
  /** Bent forward, radians: the old. */
  hunch: number;
  /** A dog's coat, if they walk one. */
  dog: string | null;
}

export interface Persona {
  id: number;
  kind: Kind;
  /** As written in the language; its reading (kana, pinyin) if it has one; in Latin letters. */
  name: { say: string; reading?: string; latin: string };
  /** Years. */
  age: number;
  gender: 'f' | 'm';
  /** What they do, in a few English words (for the language model and the player). */
  life: string;
  /** A few English words of how they are. */
  temper: string;
  traits: Traits;
  carried: Carried;
  /** How well they know the city, 0 to 1: a tourist may lose their way. */
  knowsCity: number;
  /** What they carry without trouble, kg. */
  strength: number;
  /** Their voice: a speaker of the voice model, and how they sound. */
  voice: { speaker: string; style: string };
  look: Look;
  /** Their own number from 0 to 1, for choices that must stay the same. */
  seed: number;
}

interface KindInfo {
  weight: number;
  ages: [number, number];
  life: (gender: 'f' | 'm') => string;
  carried: Carried | Carried[];
  /** Added to the traits drawn at random. */
  traits: Partial<Traits>;
}

export const KINDS: Record<Kind, KindInfo> = {
  office: { weight: 18, ages: [24, 58], life: () => 'works in an office nearby', carried: ['briefcase', 'bag', null], traits: { hurry: 0.3 } },
  student: { weight: 13, ages: [16, 23], life: () => 'a student', carried: 'backpack', traits: { chatty: 0.2, trust: 0.1 } },
  elder: { weight: 10, ages: [66, 88], life: (g) => (g === 'f' ? 'a retired woman who lives in the neighbourhood' : 'a retired man who lives in the neighbourhood'), carried: ['cane', 'bag', null], traits: { pride: 0.3, hurry: -0.3, warmth: 0.1 } },
  parent: { weight: 6, ages: [28, 44], life: (g) => (g === 'f' ? 'a mother, out with her child' : 'a father, out with his child'), carried: ['bag', null], traits: { hurry: 0.1 } },
  child: { weight: 0, ages: [5, 9], life: () => 'a child, out with their parent', carried: null, traits: { trust: 0.2, chatty: 0.3 } },
  dogwalker: { weight: 6, ages: [20, 75], life: () => 'walking their dog', carried: null, traits: { warmth: 0.15, hurry: -0.2 } },
  courier: { weight: 5, ages: [19, 45], life: () => 'a delivery courier', carried: 'parcel', traits: { hurry: 0.45 } },
  tourist: { weight: 8, ages: [19, 65], life: () => 'a tourist visiting the city', carried: ['backpack', null], traits: { trust: 0.25, warmth: 0.1, hurry: -0.2 } },
  traveller: { weight: 5, ages: [22, 70], life: () => 'travelling, with luggage', carried: 'suitcase', traits: {} },
  shopper: { weight: 9, ages: [20, 72], life: () => 'out shopping', carried: 'bag', traits: {} },
  jogger: { weight: 4, ages: [18, 55], life: () => 'out for a run', carried: null, traits: { hurry: 0.2, pride: 0.1 } },
  friend: { weight: 8, ages: [17, 35], life: () => 'out with a friend', carried: ['bag', 'backpack', null], traits: { chatty: 0.3, warmth: 0.1 } },
  cleaner: { weight: 3, ages: [30, 68], life: () => 'keeps the streets clean', carried: 'broom', traits: { hurry: -0.2, tidy: 0.5 } },
  officer: { weight: 0, ages: [24, 55], life: () => 'a police officer on patrol', carried: null, traits: { pride: 0.2, trust: 0.1, tidy: 0.3 } },
};

/** What each of these wears most. */
const COATS = ['#3f5f8f', '#d9cdbb', '#2c2f36', '#b8555f', '#5f8f7a', '#e0b85a', '#8a7fb0', '#f0eee8', '#7c5a48', '#4d6e9e', '#c46a3a', '#6a8f4a'];
const SUITS = ['#2c2f36', '#3b4458', '#4a4d59', '#23272f'];
const TROUSERS = ['#23272f', '#3b4a66', '#6a6259', '#b5ab98', '#4a3f3a'];
const HAIR = ['#1d1b1e', '#3b2a22', '#6b4a34', '#a9794c', '#232838', '#d7c089'];
const GREY = ['#c9c9c9', '#a9a9ad', '#e2e2e2'];
const SKIN = ['#ffffff', '#f6e3d5', '#e6c9b0', '#c9a184', '#9c7357'];
const DOGS = ['#d9b27c', '#3a2f28', '#f2efe9', '#a0623a', '#7d7d80'];
const CAPS = ['#b8333f', '#2f5fa8', '#e3b04b', '#20242b'];

/** A name: as written, its reading (kana, pinyin), and in Latin letters. */
type Name = [string, string?, string?];
const NAMES: Record<string, { f: Name[]; m: Name[]; family?: Name[]; familyFirst?: boolean; joined?: boolean }> = {
  ja: {
    f: [['由紀', 'ゆき', 'Yuki'], ['遥', 'はるか', 'Haruka'], ['さくら', 'さくら', 'Sakura'], ['愛子', 'あいこ', 'Aiko'], ['芽衣', 'めい', 'Mei'], ['恵美', 'えみ', 'Emi'], ['香織', 'かおり', 'Kaori'], ['七海', 'ななみ', 'Nanami'], ['里奈', 'りな', 'Rina'], ['幸子', 'さちこ', 'Sachiko'], ['弘子', 'ひろこ', 'Hiroko'], ['美緒', 'みお', 'Mio']],
    m: [['健二', 'けんじ', 'Kenji'], ['拓海', 'たくみ', 'Takumi'], ['陽翔', 'はると', 'Haruto'], ['颯太', 'そうた', 'Sota'], ['大輝', 'だいき', 'Daiki'], ['蓮', 'れん', 'Ren'], ['浩', 'ひろし', 'Hiroshi'], ['和夫', 'かずお', 'Kazuo'], ['悠斗', 'ゆうと', 'Yuto'], ['翔太', 'しょうた', 'Shota'], ['誠', 'まこと', 'Makoto'], ['一郎', 'いちろう', 'Ichiro']],
    family: [['田中', 'たなか', 'Tanaka'], ['鈴木', 'すずき', 'Suzuki'], ['佐藤', 'さとう', 'Sato'], ['高橋', 'たかはし', 'Takahashi'], ['渡辺', 'わたなべ', 'Watanabe'], ['伊藤', 'いとう', 'Ito'], ['山本', 'やまもと', 'Yamamoto'], ['中村', 'なかむら', 'Nakamura'], ['小林', 'こばやし', 'Kobayashi'], ['加藤', 'かとう', 'Kato']],
    familyFirst: true,
    joined: true,
  },
  zh: {
    f: [['李娜', 'Lǐ Nà', 'Li Na'], ['王芳', 'Wáng Fāng', 'Wang Fang'], ['张敏', 'Zhāng Mǐn', 'Zhang Min'], ['刘洋', 'Liú Yáng', 'Liu Yang'], ['陈静', 'Chén Jìng', 'Chen Jing'], ['赵蕾', 'Zhào Lěi', 'Zhao Lei'], ['黄梅', 'Huáng Méi', 'Huang Mei'], ['林雪', 'Lín Xuě', 'Lin Xue']],
    m: [['王伟', 'Wáng Wěi', 'Wang Wei'], ['李强', 'Lǐ Qiáng', 'Li Qiang'], ['张军', 'Zhāng Jūn', 'Zhang Jun'], ['刘波', 'Liú Bō', 'Liu Bo'], ['陈浩', 'Chén Hào', 'Chen Hao'], ['杨涛', 'Yáng Tāo', 'Yang Tao'], ['周明', 'Zhōu Míng', 'Zhou Ming'], ['吴刚', 'Wú Gāng', 'Wu Gang']],
  },
  ko: {
    f: [['김지우', undefined, 'Kim Ji-woo'], ['이서연', undefined, 'Lee Seo-yeon'], ['박민지', undefined, 'Park Min-ji'], ['최유나', undefined, 'Choi Yu-na'], ['정하은', undefined, 'Jung Ha-eun'], ['강수아', undefined, 'Kang Su-a']],
    m: [['김민준', undefined, 'Kim Min-jun'], ['이도현', undefined, 'Lee Do-hyun'], ['박지훈', undefined, 'Park Ji-hoon'], ['최승우', undefined, 'Choi Seung-woo'], ['정태양', undefined, 'Jung Tae-yang'], ['강현우', undefined, 'Kang Hyun-woo']],
  },
  es: {
    f: [['Lucía'], ['María'], ['Carmen'], ['Sofía'], ['Elena'], ['Paula'], ['Isabel'], ['Marta']],
    m: [['Javier'], ['Carlos'], ['Pablo'], ['Miguel'], ['Diego'], ['Antonio'], ['Luis'], ['Andrés']],
    family: [['García'], ['López'], ['Martín'], ['Sánchez'], ['Romero'], ['Navarro']],
  },
  fr: {
    f: [['Camille'], ['Léa'], ['Chloé'], ['Manon'], ['Juliette'], ['Claire'], ['Sophie'], ['Élise']],
    m: [['Lucas'], ['Hugo'], ['Louis'], ['Thomas'], ['Julien'], ['Antoine'], ['Pierre'], ['Nicolas']],
    family: [['Martin'], ['Bernard'], ['Dubois'], ['Moreau'], ['Laurent'], ['Lefèvre']],
  },
  de: {
    f: [['Anna'], ['Lena'], ['Julia'], ['Laura'], ['Katrin'], ['Sabine'], ['Marie'], ['Greta']],
    m: [['Jonas'], ['Lukas'], ['Felix'], ['Stefan'], ['Markus'], ['Tobias'], ['Klaus'], ['Paul']],
    family: [['Müller'], ['Schmidt'], ['Schneider'], ['Fischer'], ['Weber'], ['Becker']],
  },
  en: {
    f: [['Emma'], ['Olivia'], ['Grace'], ['Amelia'], ['Ruth'], ['Chloe'], ['Hannah'], ['Maya']],
    m: [['James'], ['Oliver'], ['Noah'], ['Arthur'], ['Daniel'], ['Sam'], ['Leo'], ['George']],
    family: [['Smith'], ['Jones'], ['Taylor'], ['Brown'], ['Wilson'], ['Evans']],
  },
};

/** The voice model's speakers: women, men, and the low voice of an older man. */
const WOMEN = ['ono_anna', 'serena', 'vivian', 'sohee'];
const MEN = ['dylan', 'eric', 'ryan', 'aiden'];
const OLD_MAN = 'uncle_fu';

function voiceOf(kind: Kind, gender: 'f' | 'm', age: number, traits: Traits, pick: number): Persona['voice'] {
  const speakers = gender === 'f' || kind === 'child' ? WOMEN : age > 60 ? [OLD_MAN] : MEN;
  const speaker = speakers[Math.floor(pick * speakers.length)];
  const who =
    kind === 'child'
      ? 'A small child, high and lively'
      : age > 65
        ? `An old ${gender === 'f' ? 'woman' : 'man'}, slow and a little creaky`
        : age < 24
          ? `A young ${gender === 'f' ? 'woman' : 'man'}, casual`
          : `A ${gender === 'f' ? 'woman' : 'man'} in their ${Math.floor(age / 10) * 10}s`;
  const manner = traits.warmth > 0.65 ? 'warm and friendly' : traits.trust < 0.3 ? 'reserved and a little guarded' : traits.hurry > 0.7 ? 'quick and busy' : 'natural and everyday';
  return { speaker, style: `${who}, ${manner}.` };
}

/** How they are, in a few words. Pure. */
export function temperOf(traits: Traits): string {
  const words: string[] = [];
  words.push(traits.warmth > 0.65 ? 'warm' : traits.warmth < 0.3 ? 'curt' : 'polite');
  if (traits.trust < 0.3) words.push('wary of strangers');
  else if (traits.trust > 0.7) words.push('trusting');
  if (traits.pride > 0.65) words.push('proud, hates to be helped');
  if (traits.chatty > 0.7) words.push('talkative');
  else if (traits.chatty < 0.25) words.push('quiet');
  if (traits.hurry > 0.7) words.push('always in a hurry');
  if (traits.tidy > 0.75) words.push('tidy');
  else if (traits.tidy < 0.25) words.push('careless');
  else if (traits.hurry < 0.25) words.push('unhurried');
  return words.join(', ');
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Someone: the `id`th person of the city with this seed. Pure. */
export function makePersona(seed: number, id: number, language: string, kind?: Kind): Persona {
  const next = random(hashText(`${seed}:person:${id}`));
  const one = <T,>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  kind ??= pickWeighted(
    (Object.keys(KINDS) as Kind[]).map((k) => ({ item: k, weight: KINDS[k].weight })),
    next,
  );
  const info = KINDS[kind];
  const gender: 'f' | 'm' = next() < 0.5 ? 'f' : 'm';
  const age = Math.round(info.ages[0] + next() * (info.ages[1] - info.ages[0]));
  const base = (key: keyof Traits) => clamp01(0.2 + next() * 0.6 + (info.traits[key] ?? 0));
  const traits: Traits = { warmth: base('warmth'), trust: base('trust'), pride: base('pride'), chatty: base('chatty'), hurry: base('hurry'), tidy: base('tidy') };
  const names = NAMES[language] ?? NAMES.en;
  const given = one(names[gender]);
  const family = names.family && kind !== 'child' && next() < 0.6 ? one(names.family) : null;
  const [first, second] = family ? (names.familyFirst ? [family, given] : [given, family]) : [given, null];
  const join = (a?: string, b?: string) => (b === undefined ? a : names.joined ? `${a}${b}` : `${a} ${b}`);
  const name: Persona['name'] = {
    say: join(first[0], second?.[0]) ?? first[0],
    reading: first[1] === undefined ? undefined : join(first[1], second?.[1]),
    latin: (second ? `${first[2] ?? first[0]} ${second[2] ?? second[0]}` : (first[2] ?? first[0])),
  };
  const carried = Array.isArray(info.carried) ? one(info.carried) : info.carried;
  const old = age > 62;
  const look: Look = {
    coat: kind === 'office' ? one(SUITS) : kind === 'officer' ? '#1f2d4d' : kind === 'courier' ? '#d9762b' : kind === 'cleaner' ? '#3f8f52' : kind === 'jogger' ? one(['#e0485a', '#3ca7d8', '#f2f2f2']) : one(COATS),
    trousers: kind === 'jogger' ? '#20242b' : kind === 'officer' ? '#1b2236' : one(TROUSERS),
    hair: old ? one(GREY) : one(HAIR),
    skin: one(SKIN),
    longHair: gender === 'f' && next() < 0.65,
    skirt: gender === 'f' && kind !== 'jogger' && kind !== 'cleaner' && next() < 0.4,
    cap: kind === 'officer' ? '#1f2d4d' : kind === 'courier' ? '#d9762b' : kind === 'cleaner' ? '#3f8f52' : (kind === 'tourist' || kind === 'jogger') && next() < 0.5 ? one(CAPS) : null,
    size: kind === 'child' ? 0.58 + next() * 0.1 : (gender === 'f' ? 0.92 : 0.98) + next() * 0.09 - (old ? 0.04 : 0),
    hunch: old ? 0.08 + next() * 0.1 : 0,
    dog: kind === 'dogwalker' ? one(DOGS) : null,
  };
  const knowsCity = kind === 'tourist' ? 0.15 + next() * 0.3 : kind === 'traveller' ? 0.5 + next() * 0.3 : kind === 'child' ? 0.3 : 0.85 + next() * 0.15;
  // Grown-ups carry 10 to 25 kg easily; the old and children less.
  const strength = kind === 'child' ? 4 : (age > 70 ? 7 : age > 60 ? 11 : 14) + next() * 10 * (age > 60 ? 0.4 : 1);
  return {
    id,
    kind,
    knowsCity,
    strength,
    name,
    age,
    gender,
    life: info.life(gender),
    temper: temperOf(traits),
    traits,
    carried,
    voice: voiceOf(kind, gender, age, traits, next()),
    look,
    seed: next(),
  };
}

/** How someone looks from afar, before you know their name: "a young woman with a dog". Pure. */
export function describe(persona: Persona): string {
  const { age, gender, kind } = persona;
  const who =
    kind === 'child'
      ? gender === 'f' ? 'a little girl' : 'a little boy'
      : age > 65
        ? gender === 'f' ? 'an old woman' : 'an old man'
        : age < 24
          ? gender === 'f' ? 'a young woman' : 'a young man'
          : gender === 'f' ? 'a woman' : 'a man';
  const what: Partial<Record<Kind, string>> = {
    office: 'in a suit',
    student: 'with a school bag',
    dogwalker: 'with a dog',
    courier: 'with a parcel',
    tourist: 'who looks like a tourist',
    traveller: 'with a suitcase',
    shopper: 'with shopping',
    jogger: 'out running',
    cleaner: 'with a broom',
    officer: 'in a police uniform',
  };
  const extra = what[kind] ?? (persona.carried === 'cane' ? 'with a cane' : '');
  return extra ? `${who} ${extra}` : who;
}
