import type { Subject } from '../../../core/types/subject';

/**
 * The kind of city a subject gets. A language gets a city of where it is
 * spoken; any other subject the one that fits what it is about, from the
 * words of its name, description and topics.
 */

export type StyleId = 'neon' | 'boulevard' | 'oasis' | 'future' | 'garden' | 'finance' | 'metro';

export type Body = 'body_box' | 'body_chamfer' | 'body_round' | 'body_setback' | 'body_taper' | 'body_twist' | 'body_bulge';
/** How a wall's windows are laid out: curtain glass, an office grid, homes with balconies, tall classical windows, ribbons. */
export type Facade = 'glass' | 'office' | 'homes' | 'classic' | 'ribbon';
export type Landmark = 'landmark_needle' | 'landmark_globe' | 'landmark_arch' | 'landmark_gate' | 'landmark_clock';

export interface CityStyle {
  id: StyleId;
  label: string;
  /** Heights of ordinary buildings, and of the towers towards the middle, m. */
  low: [number, number];
  high: [number, number];
  /** The share of blocks that are towers, at the middle; fewer further out. */
  towers: number;
  /** The tower in the middle. */
  centre: { body: Body; height: number };
  bodies: Body[];
  facades: Facade[];
  walls: string[];
  glass: string[];
  /** The neon, the character's trim and what lights up. */
  accents: string[];
  canopy: string[];
  tree: 'street_tree' | 'street_palm';
  landmarks: Landmark[];
  /** Share of blocks that are parks, of roofs with gardens. */
  green: number;
  /** How many signs, 0 to 1. */
  signs: number;
  /** What drifts in the air. */
  drift: string;
}

const ALL_LANDMARKS: Landmark[] = ['landmark_needle', 'landmark_globe', 'landmark_arch', 'landmark_clock'];

export const STYLES: Record<StyleId, CityStyle> = {
  neon: {
    id: 'neon', label: 'Neon metropolis', low: [14, 38], high: [70, 190], towers: 0.6, centre: { body: 'body_twist', height: 290 },
    bodies: ['body_box', 'body_chamfer', 'body_setback', 'body_taper', 'body_twist', 'body_round'], facades: ['office', 'homes', 'ribbon', 'office', 'glass'],
    walls: ['#d9d4cd', '#aeb4bd', '#6f7889', '#c9b8ac', '#8c8f96', '#4d5868'], glass: ['#6fa5c4', '#5b7fa8', '#8eb8c0'],
    accents: ['#ff4f9a', '#36d6e7', '#ffd166', '#9b6bff'], canopy: ['#f2afc4', '#f7c6d4', '#6f9a63'], tree: 'street_tree',
    landmarks: ['landmark_gate', 'landmark_needle', 'landmark_arch', 'landmark_globe'], green: 0.06, signs: 1, drift: '#ffc2d6',
  },
  boulevard: {
    id: 'boulevard', label: 'Grand boulevards', low: [15, 28], high: [50, 140], towers: 0.3, centre: { body: 'body_setback', height: 220 },
    bodies: ['body_box', 'body_chamfer', 'body_setback', 'body_taper'], facades: ['classic', 'classic', 'classic', 'homes', 'glass'],
    walls: ['#eadcc3', '#d8c3a5', '#e6cfc0', '#cfc6b8', '#b98f78'], glass: ['#7f9fb0', '#8d9f9a'],
    accents: ['#e8b75a', '#c94f4f', '#4f86c9'], canopy: ['#6f9a63', '#87a760', '#d3a253'], tree: 'street_tree',
    landmarks: ['landmark_clock', 'landmark_arch', 'landmark_needle'], green: 0.14, signs: 0.35, drift: '#e8c27c',
  },
  oasis: {
    id: 'oasis', label: 'Desert skyline', low: [10, 26], high: [80, 220], towers: 0.5, centre: { body: 'body_taper', height: 340 },
    bodies: ['body_round', 'body_taper', 'body_twist', 'body_bulge', 'body_box'], facades: ['glass', 'ribbon', 'homes', 'office'],
    walls: ['#e8d3ad', '#d8b98c', '#f0e2c8', '#c9a27c'], glass: ['#5fa9b5', '#c9a86a', '#6a8fb8'],
    accents: ['#f2b84b', '#2fc4b2', '#e8735a'], canopy: ['#6f9a58', '#86a85e'], tree: 'street_palm',
    landmarks: ['landmark_globe', 'landmark_needle', 'landmark_arch'], green: 0.08, signs: 0.5, drift: '#f0d7a6',
  },
  future: {
    id: 'future', label: 'Science city', low: [18, 45], high: [90, 230], towers: 0.7, centre: { body: 'body_twist', height: 330 },
    bodies: ['body_twist', 'body_round', 'body_bulge', 'body_taper', 'body_chamfer'], facades: ['glass', 'glass', 'ribbon'],
    walls: ['#e8edf0', '#c3ccd4', '#53606e', '#f4f1ea'], glass: ['#4f93c9', '#5fc0c8', '#7b7fd0'],
    accents: ['#35e0ff', '#7c6bff', '#5dffc0'], canopy: ['#5f9a7c', '#7fb89a'], tree: 'street_tree',
    landmarks: ['landmark_globe', 'landmark_needle', 'landmark_arch'], green: 0.1, signs: 0.6, drift: '#a8e8ff',
  },
  garden: {
    id: 'garden', label: 'Garden city', low: [12, 30], high: [55, 150], towers: 0.4, centre: { body: 'body_bulge', height: 240 },
    bodies: ['body_round', 'body_bulge', 'body_chamfer', 'body_taper'], facades: ['homes', 'homes', 'ribbon', 'glass'],
    walls: ['#eef0e6', '#d5dccb', '#c9b79f', '#b8c7b0'], glass: ['#6fb3a0', '#86b8a0'],
    accents: ['#6fe39a', '#ffd98a', '#5ac8d8'], canopy: ['#5c9458', '#78ad62', '#94bf70', '#f0b7c4'], tree: 'street_tree',
    landmarks: ['landmark_globe', 'landmark_clock', 'landmark_needle'], green: 0.3, signs: 0.3, drift: '#bfe8a0',
  },
  finance: {
    id: 'finance', label: 'Financial district', low: [25, 55], high: [100, 240], towers: 0.8, centre: { body: 'body_setback', height: 320 },
    bodies: ['body_setback', 'body_box', 'body_chamfer', 'body_taper'], facades: ['glass', 'office', 'office'],
    walls: ['#8e969e', '#c4bcae', '#4f5963', '#a89f92'], glass: ['#4f7894', '#6b8c86', '#8a7b5c'],
    accents: ['#f0c060', '#4fb0ff', '#5be0a0'], canopy: ['#5f8f5c', '#7aa060'], tree: 'street_tree',
    landmarks: ['landmark_arch', 'landmark_clock', 'landmark_needle'], green: 0.07, signs: 0.5, drift: '#f2e2b8',
  },
  metro: {
    id: 'metro', label: 'Metropolis', low: [14, 40], high: [70, 190], towers: 0.55, centre: { body: 'body_taper', height: 280 },
    bodies: ['body_box', 'body_chamfer', 'body_round', 'body_setback', 'body_twist', 'body_taper'], facades: ['glass', 'office', 'homes', 'ribbon'],
    walls: ['#cfc8bd', '#9aa4ad', '#b5836c', '#5c6670', '#e2ddd2'], glass: ['#6899b8', '#5f8c8c', '#8298b8'],
    accents: ['#4fd0e0', '#ff7a6b', '#ffd166'], canopy: ['#6a9a5e', '#85a862', '#d0a050'], tree: 'street_tree',
    landmarks: ALL_LANDMARKS, green: 0.12, signs: 0.6, drift: '#f3dfb0',
  },
};

const BY_LANGUAGE: Record<string, StyleId> = {
  ja: 'neon', zh: 'neon', ko: 'neon', ar: 'oasis', hi: 'oasis',
  es: 'boulevard', fr: 'boulevard', de: 'boulevard', it: 'boulevard', pt: 'boulevard', ru: 'boulevard', nl: 'boulevard',
};

/** Words by the start of them, so "biolog" is biology and biological. */
const ABOUT: [StyleId, RegExp][] = [
  ['garden', /\b(biolog|botan|ecolog|environment|nature|natural|plant|agricultur|medic|anatom|health|nurs|chemi|biochem|zoolog|genetic|nutrition|pharma|physiolog|climate)/g],
  ['finance', /\b(econom|microeconom|macroeconom|financ|accounting|business|market|management|invest|banking|trading|tax(es)?\b|statistic|entrepreneur)/g],
  ['boulevard', /\b(histor|law\b|legal|philosoph|literature|literary|music|art\b|arts\b|architect|politic|theolog|classic|latin|poet|linguist|grammar|civics)/g],
  ['future', /\b(physic|optic|math|calculus|algebra|geometr|program|coding|computer|software|engineer|robot|quantum|astronom|space|electr|data\b|machine learning|artificial intelligence|cyber|technolog|science)/g],
];

/** The city of a subject. Its name counts three times what the rest says. Pure. */
export function styleFor(subject: Pick<Subject, 'name' | 'language' | 'description' | 'topics'>): StyleId {
  const byLanguage = BY_LANGUAGE[subject.language];
  if (byLanguage) return byLanguage;
  const name = subject.name.toLowerCase();
  const rest = [subject.description, ...subject.topics].join(' ').toLowerCase();
  let best: StyleId = 'metro';
  let most = 0;
  for (const [style, words] of ABOUT) {
    const score = (name.match(words)?.length ?? 0) * 3 + (rest.match(words)?.length ?? 0);
    if (score > most) [best, most] = [style, score];
  }
  return best;
}

/** What the shop signs say, in the language being learned: real words, to be read while walking. */
const SIGNS: Record<string, string[]> = {
  ja: ['ラーメン', '本屋', '喫茶店', '薬局', '花屋', '寿司', '駅', '図書館', '居酒屋', '映画館', '営業中', 'パン屋'],
  zh: ['书店', '茶馆', '药店', '花店', '面馆', '地铁', '图书馆', '电影院', '营业中', '咖啡'],
  ko: ['서점', '카페', '약국', '꽃집', '분식', '지하철', '도서관', '영화관', '영업중', '빵집'],
  es: ['LIBRERÍA', 'CAFÉ', 'FARMACIA', 'PANADERÍA', 'MERCADO', 'CINE', 'FLORES', 'ABIERTO'],
  fr: ['LIBRAIRIE', 'CAFÉ', 'PHARMACIE', 'BOULANGERIE', 'MARCHÉ', 'CINÉMA', 'FLEURS', 'OUVERT'],
  de: ['BUCHHANDLUNG', 'CAFÉ', 'APOTHEKE', 'BÄCKEREI', 'MARKT', 'KINO', 'BLUMEN', 'GEÖFFNET'],
  it: ['LIBRERIA', 'CAFFÈ', 'FARMACIA', 'PANETTERIA', 'MERCATO', 'CINEMA', 'FIORI', 'APERTO'],
  pt: ['LIVRARIA', 'CAFÉ', 'FARMÁCIA', 'PADARIA', 'MERCADO', 'CINEMA', 'FLORES', 'ABERTO'],
  ru: ['КНИГИ', 'КАФЕ', 'АПТЕКА', 'ПЕКАРНЯ', 'РЫНОК', 'КИНО', 'ЦВЕТЫ', 'ОТКРЫТО'],
  ar: ['مكتبة', 'مقهى', 'صيدلية', 'مخبز', 'سوق', 'سينما', 'زهور', 'مفتوح'],
  hi: ['पुस्तकालय', 'चाय', 'दवाई', 'बाज़ार', 'सिनेमा', 'फूल', 'होटल', 'खुला'],
  nl: ['BOEKHANDEL', 'CAFÉ', 'APOTHEEK', 'BAKKERIJ', 'MARKT', 'BIOSCOOP', 'BLOEMEN', 'OPEN'],
};
const GENERAL_SIGNS: Record<StyleId, string[]> = {
  neon: ['BOOKS', 'CAFE', 'ARCADE', 'NOODLES', '24H', 'CINEMA'],
  boulevard: ['ARCHIVE', 'MUSEUM', 'THEATRE', 'GALLERY', 'CAFE', 'BOOKS'],
  oasis: ['BAZAAR', 'HOTEL', 'CAFE', 'MUSEUM', 'MARKET'],
  future: ['LAB', 'OBSERVATORY', 'ROBOTICS', 'REACTOR', 'DATA', 'INSTITUTE'],
  garden: ['CLINIC', 'HERBARIUM', 'LAB', 'GREENHOUSE', 'MARKET', 'CAFE'],
  finance: ['EXCHANGE', 'BANK', 'CAPITAL', 'AUDIT', 'TRUST', 'CAFE'],
  metro: ['BOOKS', 'CAFE', 'MARKET', 'CINEMA', 'HOTEL', 'GALLERY'],
};

export function signWords(style: StyleId, language: string): string[] {
  return SIGNS[language] ?? GENERAL_SIGNS[style];
}
