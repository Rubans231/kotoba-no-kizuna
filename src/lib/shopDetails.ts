import type { ShopEffect } from '../data/shop';
import type { RelationshipStats } from './relationship';

const STAT_NAMES: Record<keyof RelationshipStats, string> = {
  trust: 'Trust',
  respect: 'Respect',
  comfort: 'Comfort',
  friendship: 'Friendship',
  affection: 'Affection',
  studyCompatibility: 'Study fit',
  sharedMemories: 'Memories',
};

export interface Stat {
  label: string;
  value: string;
}

/** Who gets it and what it does, for the popup of an item. */
export function effectStats(effect: ShopEffect): { summary: string; stats: Stat[] } {
  switch (effect.kind) {
    case 'gift':
    case 'giftAll': {
      const stats: Stat[] = [{ label: 'Bond experience', value: `+${effect.xp}` }];
      for (const [key, value] of Object.entries(effect.stats)) {
        if (value) stats.push({ label: STAT_NAMES[key as keyof RelationshipStats] ?? key, value: `${value > 0 ? '+' : ''}${value}` });
      }
      return {
        summary: effect.kind === 'gift' ? 'A gift for one companion you choose.' : 'A gift for every companion you have.',
        stats,
      };
    }
    case 'extraNew':
      return { summary: "More new cards today, in the deck you're studying.", stats: [{ label: 'Extra new cards', value: `+${effect.cards}` }] };
    case 'currency':
      return { summary: 'An exchange into another currency.', stats: [{ label: `You get (${effect.currency})`, value: `+${effect.amount}` }] };
    case 'companion':
      return {
        summary: 'A new companion, made for you like a Random banner hit.',
        stats: [{ label: 'Rarity', value: `${effect.rarity}★` }],
      };
  }
}
