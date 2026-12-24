import type { RelationshipStats } from '../lib/relationship';

/**
 * The calendar the seasonal banner follows: a built-in year of Japanese
 * seasons and festivals. Each event runs from its start until the next one
 * starts, and comes back every year. The banner's name, colours, background
 * picture, the characters made for it and its own gift all come from here.
 */
export interface SeasonEvent {
  id: string;
  name: string;
  tagline: string;
  /** [month 1-12, day]: the first day of it. */
  start: [number, number];
  /** Two colours of the banner. */
  colors: [string, string];
  /** What the banner's background picture shows, as tags for the image model. */
  scene: string;
  /** What the characters made for this banner wear and carry, for the model that invents them. */
  outfit: string;
  /** A gift that can only be had on this banner. */
  gift: { name: string; description: string; xp: number; stats: Partial<RelationshipStats>; picture: string };
}

export const EVENTS: SeasonEvent[] = [
  {
    id: 'snow-country',
    name: 'Snow Country Nights',
    tagline: 'Hot springs, soft snow and lantern light.',
    start: [1, 15],
    colors: ['#7fb2e5', '#1d2c4d'],
    scene: 'snowy japanese village at night, onsen, lanterns, falling snow, warm windows, stars',
    outfit: 'warm winter clothes: haori or a thick scarf and mittens, snow on the shoulders, cheeks red from the cold',
    gift: { name: 'Hot spring bun', description: 'Steaming and sweet, eaten in the snow.', xp: 40, stats: { comfort: 5, friendship: 3 }, picture: 'steamed bun, manju, snow, wooden plate, steam' },
  },
  {
    id: 'setsubun',
    name: 'Bean-Throwing Festival',
    tagline: 'Out with bad luck, in with good.',
    start: [2, 3],
    colors: ['#e8744f', '#3d1f2b'],
    scene: 'shrine courtyard, roasted soybeans in a wooden box, oni mask, red and black, paper lanterns, early spring light',
    outfit: 'a friendly oni costume: small horns, tiger-print details, a red and black outfit, carrying a box of beans',
    gift: { name: 'Lucky beans', description: 'One for every year of your age. Trust and luck.', xp: 35, stats: { trust: 4, sharedMemories: 3 }, picture: 'wooden masu box of roasted soybeans, oni mask, red background' },
  },
  {
    id: 'cherry-blossom',
    name: 'Cherry Blossom Festival',
    tagline: 'Petals everywhere, and a picnic under the trees.',
    start: [3, 1],
    colors: ['#f4a6c0', '#3b2745'],
    scene: 'cherry blossom trees in full bloom, falling petals, river, spring sky, pink and white, picnic blanket',
    outfit: 'spring clothes in pink and white: a light kimono or a pastel dress, flowers in the hair, petals falling around',
    gift: { name: 'Hanami dango', description: 'Pink, white and green, under the blossoms.', xp: 40, stats: { friendship: 4, affection: 3 }, picture: 'hanami dango, three colour dumplings on a stick, cherry blossoms' },
  },
  {
    id: 'golden-week',
    name: 'Golden Week Breeze',
    tagline: 'Carp streamers over wisteria.',
    start: [4, 16],
    colors: ['#6cc6a0', '#1e3b4a'],
    scene: 'carp streamers koinobori in a blue sky, wisteria arbor, fresh green hills, bright spring day',
    outfit: 'light travelling clothes: a sun hat, a backpack, a pale green yukata jacket, wisteria in the hair',
    gift: { name: 'Carp streamer', description: 'It swims in the wind. Respect and shared memories.', xp: 45, stats: { respect: 3, sharedMemories: 4 }, picture: 'koinobori carp streamer, blue sky, wind, pole' },
  },
  {
    id: 'rainy-season',
    name: 'Rainy Season Hydrangeas',
    tagline: 'Umbrellas, puddles and blue hydrangeas.',
    start: [5, 21],
    colors: ['#6e8fd8', '#232a4a'],
    scene: 'hydrangea flowers in the rain, blue and purple, wet stone path, umbrellas, puddle reflections, soft grey sky',
    outfit: 'rain clothes: a transparent umbrella, a raincoat in blue, rain boots, hydrangea hair clip',
    gift: { name: 'Hydrangea umbrella', description: 'Shared under the rain. Comfort and affection.', xp: 45, stats: { comfort: 4, affection: 4 }, picture: 'umbrella with hydrangea print, rain drops, blue flowers' },
  },
  {
    id: 'tanabata',
    name: 'Tanabata Star Festival',
    tagline: 'Wishes on paper strips, under the Milky Way.',
    start: [7, 1],
    colors: ['#8a7be8', '#10163a'],
    scene: 'bamboo with colourful paper wish strips tanzaku, milky way, starry night sky, river of stars',
    outfit: 'a deep blue yukata with star patterns, hair ornament shaped like a star, holding a wish strip',
    gift: { name: 'Wish strip', description: 'A wish for the two of you. Trust and shared memories.', xp: 50, stats: { trust: 4, sharedMemories: 4 }, picture: 'tanzaku paper wish strip, bamboo branch, stars' },
  },
  {
    id: 'summer-matsuri',
    name: 'Summer Matsuri',
    tagline: 'Stalls, fireworks and a yukata.',
    start: [7, 26],
    colors: ['#f2a03d', '#3a1d3f'],
    scene: 'summer festival at night, food stalls, red paper lanterns, fireworks over the sea, yukata crowd',
    outfit: 'a yukata with bright patterns, an obi bow, uchiwa fan, goldfish in a bag, festival mask on the side of the head',
    gift: { name: 'Goldfish bag', description: 'Won at the stall. Friendship and affection.', xp: 45, stats: { friendship: 4, affection: 4 }, picture: 'goldfish in a plastic bag of water, festival stall, lantern light' },
  },
  {
    id: 'harvest-moon',
    name: 'Harvest Moon Gathering',
    tagline: 'Moon-viewing with dumplings and pampas grass.',
    start: [9, 1],
    colors: ['#f0d27a', '#2c2748'],
    scene: 'full harvest moon over pampas grass susuki, tsukimi dango on a stand, autumn night, rabbit silhouette',
    outfit: 'an autumn kimono in gold and plum, rabbit-ear hair ornament, pampas grass in hand',
    gift: { name: 'Tsukimi dango', description: 'Eaten under the full moon. Comfort and friendship.', xp: 45, stats: { comfort: 4, friendship: 4 }, picture: 'tsukimi dango pyramid on a wooden stand, full moon, pampas grass' },
  },
  {
    id: 'midnight-masquerade',
    name: 'Midnight Masquerade',
    tagline: 'Lanterns, masks and a harmless haunting.',
    start: [10, 15],
    colors: ['#b26be0', '#1b102b'],
    scene: 'haunted festival street at night, jack-o-lanterns, paper lanterns, bats, purple fog, full moon',
    outfit: 'a playful costume: witch hat or fox mask, cape with purple lining, small lantern, candy pouch',
    gift: { name: 'Candy lantern', description: 'Full of sweets. Friendship and study fit.', xp: 40, stats: { friendship: 4, studyCompatibility: 3 }, picture: 'small lantern full of candy, pumpkin, purple ribbon' },
  },
  {
    id: 'autumn-leaves',
    name: 'Autumn Leaves Retreat',
    tagline: 'Maple red over a temple stair.',
    start: [11, 6],
    colors: ['#e0623a', '#33202a'],
    scene: 'red maple momiji leaves, temple stairs, golden ginkgo, autumn light, stream, falling leaves',
    outfit: 'autumn clothes: a maroon haori over a cream sweater, maple leaf hairpin, a scarf, holding a maple leaf',
    gift: { name: 'Maple leaf bookmark', description: 'Pressed between pages. Respect and study fit.', xp: 45, stats: { respect: 4, studyCompatibility: 4 }, picture: 'pressed red maple leaf bookmark, open book, wooden desk' },
  },
  {
    id: 'winter-illumination',
    name: 'Winter Illumination',
    tagline: 'Streets of light before the year ends.',
    start: [12, 5],
    colors: ['#6fd0e8', '#1a2140'],
    scene: 'city street covered in winter illuminations, blue and gold lights, snow, christmas tree, night',
    outfit: 'a winter coat in white and red, knit hat with a pom-pom, scarf, small wrapped present',
    gift: { name: 'Illumination ticket', description: 'A walk through the lights. Affection and memories.', xp: 55, stats: { affection: 5, sharedMemories: 4 }, picture: 'two tickets to a winter light festival, glowing lights, snow' },
  },
  {
    id: 'new-year',
    name: 'Hatsumode New Year',
    tagline: 'The first shrine visit of the year.',
    start: [12, 25],
    colors: ['#e94f4f', '#2a1b1b'],
    scene: 'shrine at new year dawn, torii gate, first sunrise, omikuji fortune strips, red and gold, crowd with lanterns',
    outfit: 'a festive furisode kimono in red and gold, a kanzashi in the hair, holding an omamori charm',
    gift: { name: 'Omamori charm', description: 'A blessing for the year. Trust and respect.', xp: 55, stats: { trust: 5, respect: 4 }, picture: 'omamori charm, shrine amulet, red and gold brocade, torii' },
  },
];

const key = (month: number, day: number) => month * 100 + day;

/** Events in the order of the year. */
const ORDERED = [...EVENTS].sort((a, b) => key(...a.start) - key(...b.start));

export function eventOn(date: Date): SeasonEvent {
  const now = key(date.getMonth() + 1, date.getDate());
  const started = ORDERED.filter((event) => key(...event.start) <= now);
  return started.at(-1) ?? ORDERED[ORDERED.length - 1];
}

export function nextEvent(event: SeasonEvent): SeasonEvent {
  return ORDERED[(ORDERED.indexOf(event) + 1) % ORDERED.length];
}

/** Whole days until the next event begins, counting from `date`'s day. */
export function daysLeft(date: Date): number {
  const next = nextEvent(eventOn(date));
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  let start = Date.UTC(date.getFullYear(), next.start[0] - 1, next.start[1]);
  if (start <= day) start = Date.UTC(date.getFullYear() + 1, next.start[0] - 1, next.start[1]);
  return Math.round((start - day) / 86_400_000);
}

/** The year's events in order, with the one on first. */
export function calendarFrom(date: Date): SeasonEvent[] {
  const index = ORDERED.indexOf(eventOn(date));
  return [...ORDERED.slice(index), ...ORDERED.slice(0, index)];
}

export const eventById = (id: string): SeasonEvent | undefined => EVENTS.find((event) => event.id === id);
