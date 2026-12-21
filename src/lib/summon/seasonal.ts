import { REWARD_ITEMS, eventItem } from './rewards';
import type { Reward } from './rewards';
import type { SeasonEvent } from '../../data/calendar';

/**
 * The seasonal banner: one pull at a time, for the event the calendar is at
 * (src/data/calendar.ts). A companion is made for it, in the event's theme,
 * or an item is given, among them the event's own gift.
 */
export const SEASONAL_COST = 150;
/** Pulls without a companion of five stars after which the next one is. */
export const SEASONAL_HARD_PITY = 10;
/** Chance of each result, in order; the rest are items. */
export const SEASONAL_RATES = { 5: 0.05, 4: 0.15, 3: 0.25 } as const;
/** Shards for every pull, as the Standard Summon gives them. */
export const SEASONAL_SHARDS = { 3: 8, 4: 20, 5: 60, item: 5 } as const;

export function rollSeasonal(pity: number, event: SeasonEvent, random: () => number = Math.random): { reward: Reward; nextPity: number } {
  const forced = pity + 1 >= SEASONAL_HARD_PITY;
  const roll = random();
  let rarity: 3 | 4 | 5 | null = null;
  if (forced || roll < SEASONAL_RATES[5]) rarity = 5;
  else if (roll < SEASONAL_RATES[5] + SEASONAL_RATES[4]) rarity = 4;
  else if (roll < SEASONAL_RATES[5] + SEASONAL_RATES[4] + SEASONAL_RATES[3]) rarity = 3;
  if (rarity) return { reward: { kind: 'companion', rarity }, nextPity: rarity === 5 ? 0 : pity + 1 };
  // Half of the items are the event's own.
  const item = random() < 0.5 ? eventItem(event) : REWARD_ITEMS[Math.floor(random() * REWARD_ITEMS.length)];
  return { reward: { kind: 'item', itemId: item.id }, nextPity: pity + 1 };
}
