import { random } from '../random';
import type { Civic, CivicKind } from './civic';
import { signPhrase } from './encounters';
import type { Phrase } from './encounters';
import { BLOCK, ROAD, SIZE, STREETS } from './plan';
import type { Building, CityPlan } from './plan';
import type { Streets } from './people/paths';
import type { Place } from './people/places';
import type { Landmark } from './styles';

/**
 * What the city's streets and famous buildings are called, in the language
 * being learned (with the reading and the meaning), the same for the same
 * city: for the map, its search, the cab, and the nameplates in the street.
 * Pure.
 */

/** A theme a street is named after: its English, and its word in each language ([word, reading]). */
interface Theme {
  en: string;
  ja: [string, string];
  zh: [string, string];
  ko: string;
  /** With its article, after "de": "los Cerezos", "el Puerto" (→ "del Puerto"). */
  es: string;
  /** After "Rue": "des Cerisiers", "du Port", "de la Lune". */
  fr: string;
  /** The first half of a compound: "Kirsch" → "Kirschstraße". */
  de: string;
}

const THEMES: Theme[] = [
  { en: 'Cherry', ja: ['桜', 'さくら'], zh: ['樱花', 'yīnghuā'], ko: '벚꽃', es: 'los Cerezos', fr: 'des Cerisiers', de: 'Kirsch' },
  { en: 'Pine', ja: ['松', 'まつ'], zh: ['松林', 'sōnglín'], ko: '소나무', es: 'los Pinos', fr: 'des Pins', de: 'Kiefern' },
  { en: 'Moon', ja: ['月', 'つき'], zh: ['月光', 'yuèguāng'], ko: '달빛', es: 'la Luna', fr: 'de la Lune', de: 'Mond' },
  { en: 'Star', ja: ['星', 'ほし'], zh: ['星光', 'xīngguāng'], ko: '별빛', es: 'la Estrella', fr: 'de l’Étoile', de: 'Stern' },
  { en: 'Willow', ja: ['柳', 'やなぎ'], zh: ['柳树', 'liǔshù'], ko: '버들', es: 'los Sauces', fr: 'des Saules', de: 'Weiden' },
  { en: 'Plum', ja: ['梅', 'うめ'], zh: ['梅花', 'méihuā'], ko: '매화', es: 'los Ciruelos', fr: 'des Pruniers', de: 'Pflaumen' },
  { en: 'Maple', ja: ['紅葉', 'もみじ'], zh: ['枫叶', 'fēngyè'], ko: '단풍', es: 'los Arces', fr: 'des Érables', de: 'Ahorn' },
  { en: 'Bamboo', ja: ['竹', 'たけ'], zh: ['竹林', 'zhúlín'], ko: '대나무', es: 'el Bambú', fr: 'des Bambous', de: 'Bambus' },
  { en: 'Harbour', ja: ['港', 'みなと'], zh: ['港口', 'gǎngkǒu'], ko: '항구', es: 'el Puerto', fr: 'du Port', de: 'Hafen' },
  { en: 'Sunrise', ja: ['朝日', 'あさひ'], zh: ['朝阳', 'zhāoyáng'], ko: '해돋이', es: 'el Alba', fr: 'de l’Aurore', de: 'Morgenrot' },
  { en: 'Spring', ja: ['春', 'はる'], zh: ['春风', 'chūnfēng'], ko: '봄', es: 'la Primavera', fr: 'du Printemps', de: 'Frühlings' },
  { en: 'Hill', ja: ['丘', 'おか'], zh: ['青山', 'qīngshān'], ko: '언덕', es: 'la Colina', fr: 'de la Colline', de: 'Hügel' },
  { en: 'Bell', ja: ['鐘', 'かね'], zh: ['钟楼', 'zhōnglóu'], ko: '종', es: 'la Campana', fr: 'de la Cloche', de: 'Glocken' },
  { en: 'Lantern', ja: ['提灯', 'ちょうちん'], zh: ['灯笼', 'dēnglong'], ko: '등불', es: 'los Faroles', fr: 'des Lanternes', de: 'Laternen' },
  { en: 'Garden', ja: ['庭園', 'ていえん'], zh: ['花园', 'huāyuán'], ko: '정원', es: 'el Jardín', fr: 'du Jardin', de: 'Garten' },
  { en: 'Wind', ja: ['風', 'かぜ'], zh: ['清风', 'qīngfēng'], ko: '바람', es: 'el Viento', fr: 'du Vent', de: 'Wind' },
  { en: 'Rainbow', ja: ['虹', 'にじ'], zh: ['彩虹', 'cǎihóng'], ko: '무지개', es: 'el Arcoíris', fr: 'de l’Arc-en-ciel', de: 'Regenbogen' },
  { en: 'Crane', ja: ['鶴', 'つる'], zh: ['仙鹤', 'xiānhè'], ko: '학', es: 'la Grulla', fr: 'de la Grue', de: 'Kranich' },
  { en: 'Lotus', ja: ['蓮', 'はす'], zh: ['莲花', 'liánhuā'], ko: '연꽃', es: 'el Loto', fr: 'du Lotus', de: 'Lotus' },
  { en: 'Silver', ja: ['銀', 'ぎん'], zh: ['白银', 'báiyín'], ko: '은빛', es: 'la Plata', fr: 'de l’Argent', de: 'Silber' },
];

/** A street's name: "Cherry Avenue" (north to south) or "Cherry Street" (east to west). Pure. */
export function streetPhrase(theme: Theme, alongZ: boolean, language: string): Phrase {
  const meaning = `${theme.en} ${alongZ ? 'Avenue' : 'Street'}`;
  const de = (es: string) => (es.startsWith('el ') ? `del ${es.slice(3)}` : `de ${es}`);
  switch (language) {
    case 'ja':
      return { say: `${theme.ja[0]}${alongZ ? '大通り' : '通り'}`, reading: `${theme.ja[1]}${alongZ ? 'おおどおり' : 'どおり'}`, meaning };
    case 'zh':
      return { say: `${theme.zh[0]}${alongZ ? '大道' : '路'}`, reading: `${theme.zh[1]} ${alongZ ? 'dàdào' : 'lù'}`, meaning };
    case 'ko':
      return { say: `${theme.ko}${alongZ ? '대로' : '길'}`, meaning };
    case 'es':
      return { say: `${alongZ ? 'Avenida' : 'Calle'} ${de(theme.es)}`, meaning };
    case 'fr':
      return { say: `${alongZ ? 'Avenue' : 'Rue'} ${theme.fr}`, meaning };
    case 'de':
      return { say: `${theme.de}${alongZ ? 'allee' : 'straße'}`, meaning };
    default:
      return { say: meaning, meaning };
  }
}

export interface Street {
  /** Runs north to south (x is fixed), or east to west (z is fixed). */
  alongZ: boolean;
  /** Its middle line: x for alongZ, z otherwise. */
  at: number;
  name: Phrase;
}

/** Every street of a city, named: the same for the same seed, no two alike. Pure. */
export function nameStreets(seed: number, language: string): Street[] {
  const next = random(seed ^ 0x57ee7);
  const order = THEMES.map((theme) => ({ theme, key: next() })).sort((a, b) => a.key - b.key);
  const streets: Street[] = [];
  STREETS.forEach((at, i) => streets.push({ alongZ: true, at, name: streetPhrase(order[i].theme, true, language) }));
  STREETS.forEach((at, i) => streets.push({ alongZ: false, at, name: streetPhrase(order[(i + STREETS.length) % order.length].theme, false, language) }));
  return streets;
}

/** The street someone at (x, z) is on or beside (on its pavement), if any; at a crossing, the one they are more on. Pure. */
export function streetAt(streets: Street[], x: number, z: number): Street | null {
  const reach = ROAD / 2 + 6;
  let best: Street | null = null;
  let bestD = reach;
  for (const street of streets) {
    const d = Math.abs((street.alongZ ? x : z) - street.at);
    if (d < bestD) [best, bestD] = [street, d];
  }
  return best;
}

// --- The famous buildings. ---------------------------------------------------

type TowerWord = { en: string; ja: [string, string]; zh: [string, string]; ko: string };
const TOWER_WORDS: TowerWord[] = [
  { en: 'Sky', ja: ['スカイ', 'すかい'], zh: ['天空', 'tiānkōng'], ko: '스카이' },
  { en: 'Sakura', ja: ['さくら', 'さくら'], zh: ['樱花', 'yīnghuā'], ko: '사쿠라' },
  { en: 'Harbour', ja: ['ハーバー', 'はーばー'], zh: ['海港', 'hǎigǎng'], ko: '하버' },
  { en: 'Galaxy', ja: ['ギャラクシー', 'ぎゃらくしー'], zh: ['银河', 'yínhé'], ko: '갤럭시' },
  { en: 'Sunrise', ja: ['サンライズ', 'さんらいず'], zh: ['日出', 'rìchū'], ko: '선라이즈' },
  { en: 'Crystal', ja: ['クリスタル', 'くりすたる'], zh: ['水晶', 'shuǐjīng'], ko: '크리스탈' },
  { en: 'Phoenix', ja: ['フェニックス', 'ふぇにっくす'], zh: ['凤凰', 'fènghuáng'], ko: '피닉스' },
  { en: 'Aurora', ja: ['オーロラ', 'おーろら'], zh: ['极光', 'jíguāng'], ko: '오로라' },
  { en: 'Horizon', ja: ['ホライゾン', 'ほらいぞん'], zh: ['地平线', 'dìpíngxiàn'], ko: '호라이즌' },
  { en: 'Rainbow', ja: ['レインボー', 'れいんぼー'], zh: ['彩虹', 'cǎihóng'], ko: '레인보우' },
  { en: 'Summit', ja: ['サミット', 'さみっと'], zh: ['巅峰', 'diānfēng'], ko: '서밋' },
  { en: 'Orion', ja: ['オリオン', 'おりおん'], zh: ['猎户', 'lièhù'], ko: '오리온' },
];
const TOWER: Record<string, (w: TowerWord) => Phrase> = {
  ja: (w) => ({ say: `${w.ja[0]}タワー`, reading: `${w.ja[1]}たわー`, meaning: `${w.en} Tower` }),
  zh: (w) => ({ say: `${w.zh[0]}大厦`, reading: `${w.zh[1]} dàshà`, meaning: `${w.en} Tower` }),
  ko: (w) => ({ say: `${w.ko} 타워`, meaning: `${w.en} Tower` }),
  es: (w) => ({ say: `Torre ${w.en}`, meaning: `${w.en} Tower` }),
  fr: (w) => ({ say: `Tour ${w.en}`, meaning: `${w.en} Tower` }),
  de: (w) => ({ say: `${w.en}-Turm`, meaning: `${w.en} Tower` }),
};
const CENTRE: Record<string, Phrase> = {
  ja: { say: '中央タワー', reading: 'ちゅうおうたわー', meaning: 'Central Tower' },
  zh: { say: '中央大厦', reading: 'zhōngyāng dàshà', meaning: 'Central Tower' },
  ko: { say: '중앙 타워', meaning: 'Central Tower' },
  es: { say: 'Torre Central', meaning: 'Central Tower' },
  fr: { say: 'Tour Centrale', meaning: 'Central Tower' },
  de: { say: 'Zentralturm', meaning: 'Central Tower' },
};
/** A district's landmark, after its topic: [the word in the language, its reading, English]. */
const LANDMARK_WORDS: Record<Landmark, { en: string; ja: [string, string]; zh: [string, string]; ko: string; es: string; fr: string; de: string }> = {
  landmark_gate: { en: 'Gate', ja: ['門', 'もん'], zh: ['门', 'mén'], ko: '문', es: 'Puerta', fr: 'Porte', de: 'Tor' },
  landmark_needle: { en: 'Needle', ja: ['塔', 'とう'], zh: ['塔', 'tǎ'], ko: '탑', es: 'Aguja', fr: 'Aiguille', de: 'Nadel' },
  landmark_arch: { en: 'Arch', ja: ['アーチ', 'あーち'], zh: ['拱门', 'gǒngmén'], ko: '아치', es: 'Arco', fr: 'Arche', de: 'Bogen' },
  landmark_clock: { en: 'Clock Tower', ja: ['時計台', 'とけいだい'], zh: ['钟楼', 'zhōnglóu'], ko: '시계탑', es: 'Torre del Reloj', fr: 'Tour de l’Horloge', de: 'Uhrturm' },
  landmark_globe: { en: 'Globe', ja: ['地球儀', 'ちきゅうぎ'], zh: ['地球仪', 'dìqiúyí'], ko: '지구의', es: 'Globo', fr: 'Globe', de: 'Globus' },
};

/** A district's landmark, named after its topic ("敬語の門", "The Keigo Gate"). Pure. */
export function landmarkPhrase(landmark: Landmark, topic: string, language: string): Phrase {
  const w = LANDMARK_WORDS[landmark];
  const meaning = `The ${topic} ${w.en}`;
  switch (language) {
    case 'ja':
      return { say: `${topic}の${w.ja[0]}`, reading: `${topic}の${w.ja[1]}`, meaning };
    case 'zh':
      return { say: `${topic}${w.zh[0]}`, reading: `${topic} ${w.zh[1]}`, meaning };
    case 'ko':
      return { say: `${topic} ${w.ko}`, meaning };
    case 'es':
      return { say: `${w.es} de ${topic}`, meaning };
    case 'fr':
      return { say: `${w.fr} ${/^[aeiouhéè]/i.test(topic) ? 'd’' : 'de '}${topic}`, meaning };
    case 'de':
      return { say: `${topic}-${w.de}`, meaning };
    default:
      return { say: meaning, meaning };
  }
}

/** How many of the tallest towers get a name. */
export const NAMED_TOWERS = 6;

export type MapKind = 'centre' | 'landmark' | 'tower' | CivicKind | 'cafe' | 'shop' | 'food' | 'park' | 'stop' | 'vending' | 'kiosk' | 'district';

export interface MapPlace {
  id: string;
  kind: MapKind;
  name: Phrase;
  /** Where it is drawn (a building's middle). */
  x: number;
  z: number;
  /** Where one stands at it, on the pavement: where the cab and the beacon take you. */
  door: { x: number; z: number };
  /** A building's footprint and height, for the nameplate and the map. */
  building?: Building;
  /** Famous: named in the street, searched first. */
  famous: boolean;
}

/** The tallest towers, but for the one in the middle. Pure. */
export function tallestTowers(plan: Pick<CityPlan, 'buildings'>, count = NAMED_TOWERS): Building[] {
  return plan.buildings
    .filter((b) => b.h > 40 && !(b.x === 0 && b.z === -12))
    .sort((a, b) => b.h - a.h)
    .slice(0, count);
}

/** Everything the map names: the famous buildings, the civic places, the shops, parks, stops and machines, the districts. Pure. */
export function mapPlaces(plan: CityPlan, streets: Streets, places: Place[], civic: Civic[], language: string): MapPlace[] {
  const out: MapPlace[] = [];
  const door = (x: number, z: number) => streets.point(streets.nearest(x, z));
  const centre = plan.buildings.find((b) => b.x === 0 && b.z === -12);
  if (centre) out.push({ id: 'centre', kind: 'centre', name: CENTRE[language] ?? { say: 'Central Tower', meaning: 'Central Tower' }, x: centre.x, z: centre.z, door: { x: 0, z: 16 }, building: centre, famous: true });
  plan.districts.forEach((d, i) => {
    if (i === 0 || !d.landmark) return;
    out.push({ id: `landmark-${i}`, kind: 'landmark', name: landmarkPhrase(d.landmark, d.name, language), x: d.x, z: d.z - 8, door: { ...d.arrive }, famous: true });
  });
  const next = random(plan.seed ^ 0x70e3);
  const words = TOWER_WORDS.map((w) => ({ w, key: next() })).sort((a, b) => a.key - b.key);
  tallestTowers(plan).forEach((b, i) => {
    const w = words[i % words.length].w;
    const name = TOWER[language]?.(w) ?? { say: `${w.en} Tower`, meaning: `${w.en} Tower` };
    out.push({ id: `tower-${i}`, kind: 'tower', name, x: b.x, z: b.z, door: door(b.x, b.z + b.d / 2), building: b, famous: true });
  });
  for (const c of civic) out.push({ id: c.id, kind: c.kind, name: c.name, x: c.x, z: c.z, door: { x: c.x, z: c.z }, famous: true });
  plan.districts.forEach((d, i) => out.push({ id: `district-${i}`, kind: 'district', name: { say: d.name, meaning: i === 0 ? 'The main square' : 'A district' }, x: d.x, z: d.z, door: { ...d.arrive }, famous: false }));
  for (const p of places) {
    if (p.kind === 'cafe' || p.kind === 'shop' || p.kind === 'food') {
      if (!p.word) continue;
      out.push({ id: `place-${p.id}`, kind: p.kind, name: signPhrase(p.word, language), x: p.x, z: p.z, door: { x: p.x, z: p.z }, famous: false });
    } else if (p.kind === 'stop' || p.kind === 'vending' || p.kind === 'kiosk') {
      out.push({ id: `place-${p.id}`, kind: p.kind, name: commonName(p.kind, language), x: p.x, z: p.z, door: { x: p.x, z: p.z }, famous: false });
    }
  }
  // A park once, not once for each side of its fountain.
  for (const block of plan.blocks) {
    if (block.park) out.push({ id: `park-${block.x},${block.z}`, kind: 'park', name: commonName('park', language), x: block.x, z: block.z, door: door(block.x, block.z + BLOCK / 2), famous: false });
  }
  return out;
}

type Common = 'stop' | 'vending' | 'kiosk' | 'park';
const COMMON_EN: Record<Common, string> = { stop: 'Bus stop', vending: 'Vending machine', kiosk: 'Kiosk', park: 'Park' };
/** The everyday places, in each language: [word, reading]. */
const COMMON: Record<string, Record<Common, [string, string?]>> = {
  ja: { stop: ['バス停', 'ばすてい'], vending: ['自動販売機', 'じどうはんばいき'], kiosk: ['売店', 'ばいてん'], park: ['公園', 'こうえん'] },
  zh: { stop: ['公交车站', 'gōngjiāo chēzhàn'], vending: ['自动售货机', 'zìdòng shòuhuòjī'], kiosk: ['小卖部', 'xiǎomàibù'], park: ['公园', 'gōngyuán'] },
  ko: { stop: ['버스 정류장'], vending: ['자판기'], kiosk: ['매점'], park: ['공원'] },
  es: { stop: ['Parada de autobús'], vending: ['Máquina expendedora'], kiosk: ['Quiosco'], park: ['Parque'] },
  fr: { stop: ['Arrêt de bus'], vending: ['Distributeur'], kiosk: ['Kiosque'], park: ['Parc'] },
  de: { stop: ['Bushaltestelle'], vending: ['Automat'], kiosk: ['Kiosk'], park: ['Park'] },
};

/** A bus stop, a vending machine, a kiosk, a park: in the language. Pure. */
export function commonName(kind: Common, language: string): Phrase {
  const word = COMMON[language]?.[kind];
  return word ? { say: word[0], reading: word[1], meaning: COMMON_EN[kind] } : { say: COMMON_EN[kind], meaning: COMMON_EN[kind] };
}

/** Katakana to hiragana, lower case, without spaces or tone marks: for matching what is typed. Pure. */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s'’\-・]/g, '')
    .toLowerCase();
}

/** Places whose name (in the language, its reading, or in English) has what was typed: the best first. Pure. */
export function searchPlaces(places: MapPlace[], query: string, limit = 8): MapPlace[] {
  const q = fold(query);
  if (!q) return [];
  const scored: { p: MapPlace; score: number }[] = [];
  const seen = new Set<string>();
  for (const p of places) {
    const texts = [p.name.say, p.name.reading ?? '', p.name.meaning].map(fold);
    let score = 0;
    for (const t of texts) {
      if (!t) continue;
      if (t === q) score = Math.max(score, 4);
      else if (t.startsWith(q)) score = Math.max(score, 3);
      else if (t.includes(q)) score = Math.max(score, 2);
    }
    if (!score) continue;
    // One of a kind of shop: the same sign many times over is one result, the nearest to the middle.
    const key = p.famous ? p.id : `${p.kind}:${p.name.say}`;
    if (seen.has(key)) continue;
    seen.add(key);
    scored.push({ p, score: score + (p.famous ? 1 : 0) - Math.hypot(p.x, p.z) / (SIZE * 4) });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.p);
}

/** The nearest place of a kind to (x, z). Pure. */
export function nearestOf(places: MapPlace[], kind: MapKind, x: number, z: number): MapPlace | null {
  let best: MapPlace | null = null;
  let bestD = Infinity;
  for (const p of places) {
    if (p.kind !== kind) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best;
}

/** What a kind of place is, in English, for the map's card. */
export const KIND_LABEL: Record<MapKind, string> = {
  centre: 'The tower in the middle',
  landmark: 'A district’s landmark',
  tower: 'A tower',
  hospital: 'Hospital',
  police: 'Police station',
  station: 'Train station',
  cafe: 'Café',
  shop: 'Shop',
  food: 'Food',
  park: 'Park',
  stop: 'Bus stop',
  vending: 'Vending machine',
  kiosk: 'Kiosk',
  district: 'District',
};
