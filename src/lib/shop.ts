import type { Currency, ShopItem } from '../data/shop';
import { DAILY_POOL, DAILY_SLOTS, DEAL_FACTOR, MONTHLY_ITEMS } from '../data/shop';

/** An item as it is sold in one period: a study day, or a month of them. */
export interface Offer {
  item: ShopItem;
  price: { currency: Currency; amount: number };
  /** The day's deal, at a lower price. */
  deal: boolean;
  /** Purchases are counted per period: "day:2026-12-15" or "month:2026-12". */
  period: string;
}

/** The month a study day belongs to, as YYYY-MM. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The first study day of the month after the one `day` is in. */
export function nextMonthStart(day: string): string {
  const [year, month] = monthOf(day).split('-').map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
}

/** A number generator that gives the same numbers for the same seed. */
export function seeded(seed: string): () => number {
  // FNV-1a hash of the seed, then mulberry32.
  let state = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 0x01000193);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What the shop sells on a study day: the same all day, different the next. The first is the deal. */
export function dailyOffers(day: string): Offer[] {
  const random = seeded(`shop:${day}`);
  const pool = [...DAILY_POOL];
  // Fisher-Yates, as far as the slots go.
  for (let i = 0; i < Math.min(DAILY_SLOTS, pool.length); i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, DAILY_SLOTS).map((item, i) => ({
    item,
    price: i === 0 ? { ...item.price, amount: Math.ceil(item.price.amount * DEAL_FACTOR) } : item.price,
    deal: i === 0,
    period: `day:${day}`,
  }));
}

/** What the shop sells all month. */
export function monthlyOffers(month: string): Offer[] {
  return MONTHLY_ITEMS.map((item) => ({ item, price: item.price, deal: false, period: `month:${month}` }));
}

/** The key purchases are counted under. */
export function purchaseKey(offer: Pick<Offer, 'period' | 'item'>): string {
  return `${offer.period}/${offer.item.id}`;
}

/** How many more can be bought in this period. */
export function inStock(offer: Offer, purchases: Record<string, number>): number {
  return Math.max(0, offer.item.stock - (purchases[purchaseKey(offer)] ?? 0));
}
