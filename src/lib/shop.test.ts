import { describe, expect, it } from 'vitest';
import { DAILY_POOL, DAILY_SLOTS, MONTHLY_ITEMS } from '../data/shop';
import { dailyOffers, inStock, monthOf, monthlyOffers, nextMonthStart, purchaseKey } from './shop';

const ids = (day: string) => dailyOffers(day).map((offer) => offer.item.id);

describe('dailyOffers', () => {
  it('is the same all day and differs from day to day', () => {
    expect(ids('2026-12-15')).toEqual(ids('2026-12-15'));
    const week = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'].map((day) => ids(day).join());
    expect(new Set(week).size).toBeGreaterThan(3);
  });

  it('offers distinct items from the pool, the first at a lower price', () => {
    const offers = dailyOffers('2026-12-15');
    expect(offers).toHaveLength(DAILY_SLOTS);
    expect(new Set(offers.map((o) => o.item.id)).size).toBe(DAILY_SLOTS);
    expect(offers.every((o) => DAILY_POOL.includes(o.item))).toBe(true);
    expect(offers.map((o) => o.deal)).toEqual([true, false, false, false, false, false]);
    expect(offers[0].price.amount).toBeLessThan(offers[0].item.price.amount);
    expect(offers[1].price).toEqual(offers[1].item.price);
  });

  it('shows every item of the pool now and then', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 28; d++) for (const id of ids(`2026-02-${String(d).padStart(2, '0')}`)) seen.add(id);
    expect(seen.size).toBe(DAILY_POOL.length);
  });
});

describe('stock', () => {
  it('is counted per day and per month', () => {
    const [offer] = dailyOffers('2026-12-15');
    const tomorrow = dailyOffers('2026-12-16').find((o) => o.item.id === offer.item.id);
    const purchases = { [purchaseKey(offer)]: offer.item.stock };
    expect(inStock(offer, purchases)).toBe(0);
    if (tomorrow) expect(inStock(tomorrow, purchases)).toBe(tomorrow.item.stock);

    expect(monthOf('2026-12-31')).toBe('2026-12');
    expect(nextMonthStart('2026-12-15')).toBe('2027-01-01');
    expect(nextMonthStart('2026-02-28')).toBe('2026-03-01');
    const december = monthlyOffers('2026-12');
    expect(december.map((o) => o.item)).toEqual(MONTHLY_ITEMS);
    expect(inStock(monthlyOffers('2027-01')[0], { [purchaseKey(december[0])]: 1 })).toBe(1);
  });
});

describe('prices', () => {
  it("can't turn gems into more gems by trading them", () => {
    const all = [...DAILY_POOL, ...MONTHLY_ITEMS];
    const rate = (from: 'gems' | 'shards') =>
      Math.max(
        ...all
          .filter((i) => i.price.currency === from && i.effect.kind === 'currency')
          .map((i) => (i.effect.kind === 'currency' ? i.effect.amount / i.price.amount : 0)),
      );
    // Shards per gem, times gems per shard, stays below one.
    expect(rate('gems') * rate('shards')).toBeLessThan(1);
  });
});
