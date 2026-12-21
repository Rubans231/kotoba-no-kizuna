import { DAILY_POOL } from '../../data/shop';
import type { ShopItem } from '../../data/shop';
import { eventById } from '../../data/calendar';
import type { SeasonEvent } from '../../data/calendar';

/** What a summon can give: a companion, an item, or money. */
export type Reward =
  | { kind: 'companion'; rarity: 3 | 4 | 5 }
  | { kind: 'item'; itemId: string }
  | { kind: 'gems'; amount: number }
  | { kind: 'shards'; amount: number }
  /** A roll of the dice that costs nothing. */
  | { kind: 'freeRoll' };

/** The items a summon can give: gifts and boosts of the shop, not exchanges or companions. */
export const REWARD_ITEMS: ShopItem[] = DAILY_POOL.filter((item) => item.effect.kind === 'gift' || item.effect.kind === 'extraNew');

/** A gift that only the banner of an event gives. */
export function eventItem(event: SeasonEvent): ShopItem {
  const { gift } = event;
  return {
    id: `event:${event.id}`,
    name: gift.name,
    description: gift.description,
    price: { currency: 'gems', amount: 0 },
    stock: 0,
    effect: { kind: 'gift', xp: gift.xp, stats: gift.stats },
    picture: gift.picture,
  };
}

export function rewardItem(itemId: string): ShopItem | undefined {
  if (itemId.startsWith('event:')) {
    const event = eventById(itemId.slice(6));
    return event && eventItem(event);
  }
  return REWARD_ITEMS.find((item) => item.id === itemId);
}

/** Short, for a tile or a result. */
export function rewardLabel(reward: Reward): string {
  switch (reward.kind) {
    case 'companion':
      return `Companion ${'★'.repeat(reward.rarity)}`;
    case 'item':
      return rewardItem(reward.itemId)?.name ?? 'An item';
    case 'gems':
      return `${reward.amount} gems`;
    case 'shards':
      return `${reward.amount} shards`;
    case 'freeRoll':
      return 'Free roll';
  }
}

/** A glyph for a tile. */
export function rewardGlyph(reward: Reward): string {
  switch (reward.kind) {
    case 'companion':
      return reward.rarity === 5 ? '👑' : reward.rarity === 4 ? '💜' : '💙';
    case 'item':
      return '🎁';
    case 'gems':
      return '💎';
    case 'shards':
      return '🔹';
    case 'freeRoll':
      return '🎲';
  }
}

/** 3, 4 or 5 for a companion; null for the rest. For the reveal. */
export const rewardRarity = (reward: Reward): 3 | 4 | 5 | null => (reward.kind === 'companion' ? reward.rarity : null);
