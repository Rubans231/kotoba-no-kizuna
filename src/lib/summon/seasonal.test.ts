import { describe, expect, it } from 'vitest';
import { EVENTS } from '../../data/calendar';
import { rollSeasonal, SEASONAL_HARD_PITY } from './seasonal';
import { rewardItem } from './rewards';

const event = EVENTS[0];

describe('seasonal pulls', () => {
  it('gives a companion by the rates, and items for the rest', () => {
    expect(rollSeasonal(0, event, () => 0.01).reward).toEqual({ kind: 'companion', rarity: 5 });
    expect(rollSeasonal(0, event, () => 0.1).reward).toEqual({ kind: 'companion', rarity: 4 });
    expect(rollSeasonal(0, event, () => 0.3).reward).toEqual({ kind: 'companion', rarity: 3 });
    expect(rollSeasonal(0, event, () => 0.9).reward.kind).toBe('item');
  });

  it('gives an item that exists, the event\'s own one among them', () => {
    const roll = (values: number[]) => {
      let i = 0;
      return rollSeasonal(0, event, () => values[i++]).reward;
    };
    const own = roll([0.9, 0.2]);
    expect(own.kind === 'item' && own.itemId).toBe(`event:${event.id}`);
    const other = roll([0.9, 0.9, 0.2]);
    expect(other.kind === 'item' && rewardItem(other.itemId)).toBeTruthy();
  });

  it('guarantees a five-star at the hard pity, and counts the pulls before', () => {
    expect(rollSeasonal(SEASONAL_HARD_PITY - 1, event, () => 0.99).reward).toEqual({ kind: 'companion', rarity: 5 });
    expect(rollSeasonal(SEASONAL_HARD_PITY - 1, event, () => 0.99).nextPity).toBe(0);
    expect(rollSeasonal(3, event, () => 0.99).nextPity).toBe(4);
  });
});
