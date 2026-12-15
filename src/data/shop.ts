import type { RelationshipStats } from '../lib/relationship';

export type Currency = 'gems' | 'shards';

/** What buying an item does. */
export type ShopEffect =
  /** To one companion the player chooses: bond experience and relationship points. */
  | { kind: 'gift'; xp: number; stats: Partial<RelationshipStats> }
  /** The same, to every companion the player has. */
  | { kind: 'giftAll'; xp: number; stats: Partial<RelationshipStats> }
  /** New cards on top of the daily limit, today, in the deck of the subject studied now. */
  | { kind: 'extraNew'; cards: number }
  | { kind: 'currency'; currency: Currency; amount: number }
  /** A new generated companion of this rarity, like a Random banner hit. */
  | { kind: 'companion'; rarity: 4 | 5 };

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  price: { currency: Currency; amount: number };
  /** How many can be bought each day (daily items) or month (monthly items). */
  stock: number;
  effect: ShopEffect;
}

/**
 * The daily offers are drawn from these. A conversation turn moves a
 * relationship point by 0 to 2 (src/core/types/companion.ts), so a gift is
 * worth a few good conversations.
 */
export const DAILY_POOL: ShopItem[] = [
  {
    id: 'matcha',
    name: 'Matcha set',
    description: 'A quiet cup together. Comfort and trust.',
    price: { currency: 'gems', amount: 40 },
    stock: 2,
    effect: { kind: 'gift', xp: 25, stats: { comfort: 4, trust: 2 } },
  },
  {
    id: 'taiyaki',
    name: 'Taiyaki',
    description: 'Warm, from the stall by the station. Friendship.',
    price: { currency: 'gems', amount: 30 },
    stock: 3,
    effect: { kind: 'gift', xp: 20, stats: { friendship: 4 } },
  },
  {
    id: 'flowers',
    name: 'Bunch of flowers',
    description: 'Seasonal flowers. Affection.',
    price: { currency: 'gems', amount: 50 },
    stock: 2,
    effect: { kind: 'gift', xp: 30, stats: { affection: 5 } },
  },
  {
    id: 'notebook',
    name: 'Study notebook',
    description: 'For the words learned together. Respect and study compatibility.',
    price: { currency: 'gems', amount: 45 },
    stock: 2,
    effect: { kind: 'gift', xp: 25, stats: { respect: 3, studyCompatibility: 3 } },
  },
  {
    id: 'hairpin',
    name: 'Hairpin',
    description: 'Chosen with care. Affection and comfort.',
    price: { currency: 'shards', amount: 12 },
    stock: 1,
    effect: { kind: 'gift', xp: 45, stats: { affection: 6, comfort: 3 } },
  },
  {
    id: 'festival-tickets',
    name: 'Festival tickets',
    description: 'An evening to remember. Shared memories.',
    price: { currency: 'shards', amount: 20 },
    stock: 1,
    effect: { kind: 'gift', xp: 60, stats: { sharedMemories: 5, friendship: 3 } },
  },
  {
    id: 'study-boost',
    name: 'Study boost',
    description: '10 new cards today on top of the limit, in the subject you study now.',
    price: { currency: 'gems', amount: 40 },
    stock: 2,
    effect: { kind: 'extraNew', cards: 10 },
  },
  {
    id: 'gems-to-shards',
    name: 'Shards',
    description: '15 shards, for the Random banner.',
    price: { currency: 'gems', amount: 100 },
    stock: 3,
    effect: { kind: 'currency', currency: 'shards', amount: 15 },
  },
  {
    id: 'shards-to-gems',
    name: 'Gems',
    description: '70 gems, for the Standard Summon.',
    price: { currency: 'shards', amount: 15 },
    stock: 3,
    effect: { kind: 'currency', currency: 'gems', amount: 70 },
  },
];

export const DAILY_SLOTS = 6;
/** The day's deal costs this much of its price. */
export const DEAL_FACTOR = 0.75;

/**
 * The same every month, in fresh stock. The Random banner takes about 90
 * shards for a companion and 1,300 for a ★5 (src/lib/randomBanner.ts).
 */
export const MONTHLY_ITEMS: ShopItem[] = [
  {
    id: 'companion-4',
    name: 'Companion of the month, ★4',
    description: 'A new companion, made for you, always ★4. Counts towards the generated roster.',
    price: { currency: 'shards', amount: 150 },
    stock: 1,
    effect: { kind: 'companion', rarity: 4 },
  },
  {
    id: 'companion-5',
    name: 'Companion of the month, ★5',
    description: 'A new companion, made for you, always ★5. Counts towards the generated roster.',
    price: { currency: 'shards', amount: 600 },
    stock: 1,
    effect: { kind: 'companion', rarity: 5 },
  },
  {
    id: 'bouquet-for-all',
    name: 'Bouquet for everyone',
    description: 'A little something for every companion you have. Affection and friendship.',
    price: { currency: 'gems', amount: 250 },
    stock: 1,
    effect: { kind: 'giftAll', xp: 40, stats: { affection: 4, friendship: 3 } },
  },
  {
    id: 'shard-chest',
    name: 'Shard chest',
    description: '60 shards, at a better rate than the daily exchange.',
    price: { currency: 'gems', amount: 300 },
    stock: 2,
    effect: { kind: 'currency', currency: 'shards', amount: 60 },
  },
];
