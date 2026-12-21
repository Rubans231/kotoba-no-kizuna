import { describe, expect, it } from 'vitest';
import { effectStats } from './shopDetails';

describe('effectStats', () => {
  it('lists the experience and each stat of a gift', () => {
    const { stats } = effectStats({ kind: 'gift', xp: 20, stats: { trust: 2, comfort: 1, affection: 0 } });
    expect(stats).toEqual([
      { label: 'Bond experience', value: '+20' },
      { label: 'Trust', value: '+2' },
      { label: 'Comfort', value: '+1' },
    ]);
  });
  it('describes the other kinds', () => {
    expect(effectStats({ kind: 'extraNew', cards: 5 }).stats[0].value).toBe('+5');
    expect(effectStats({ kind: 'currency', currency: 'gems', amount: 30 }).stats[0].value).toBe('+30');
    expect(effectStats({ kind: 'companion', rarity: 5 }).stats[0].value).toBe('5★');
  });
});
