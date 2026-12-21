import { describe, expect, it } from 'vitest';
import { DAILY_POOL, MONTHLY_ITEMS } from '../../data/shop';
import { inOrder } from './shopPictures';

describe('inOrder', () => {
  it('puts what is on sale first, and every item once', () => {
    const all = [...DAILY_POOL, ...MONTHLY_ITEMS];
    const onSale = [MONTHLY_ITEMS[1], DAILY_POOL[3], DAILY_POOL[5]];
    const ordered = inOrder(onSale, all);
    expect(ordered.slice(0, 3)).toEqual(onSale);
    expect(ordered).toHaveLength(all.length);
    expect(new Set(ordered.map((i) => i.id)).size).toBe(all.length);
  });
});
