import type { Currency } from './shop';

/**
 * What the player can put on their profile page. Free ones are theirs from the
 * start; permanent ones are always in the shop (a "Profile" section); fancy ones
 * (animated) rotate in the daily and monthly offers, and are the player's for
 * good once bought. Looks are CSS classes in src/features/profile/profile.css:
 * `pf-bg--<id>`, `pf-frame--<id>`, `pf-card--<id>`.
 */
export type CosmeticKind = 'background' | 'frame' | 'cardStyle' | 'title' | 'showcaseSlot' | 'cardSlot';

export interface Cosmetic {
  id: string;
  kind: CosmeticKind;
  name: string;
  description: string;
  /** null: free. */
  price: { currency: Currency; amount: number } | null;
  /** Fancy ones are sold only while they are in the rotation. */
  rotation: 'daily' | 'monthly' | null;
  /** Moves; off with Reduce motion. */
  animated?: boolean;
  /** What a title says. */
  text?: string;
}

const gems = (amount: number) => ({ currency: 'gems' as const, amount });
const shards = (amount: number) => ({ currency: 'shards' as const, amount });

export const COSMETICS: Cosmetic[] = [
  // Backgrounds
  { id: 'dusk', kind: 'background', name: 'Dusk', description: 'The colours of the app.', price: null, rotation: null },
  { id: 'plain', kind: 'background', name: 'Plain', description: 'Nothing behind the cards.', price: null, rotation: null },
  { id: 'sakura', kind: 'background', name: 'Sakura', description: 'Pale pink fading into evening.', price: gems(150), rotation: null },
  { id: 'ocean', kind: 'background', name: 'Deep ocean', description: 'Blue going down.', price: gems(150), rotation: null },
  { id: 'grove', kind: 'background', name: 'Moss grove', description: 'Soft green light through leaves.', price: gems(150), rotation: null },
  { id: 'ember', kind: 'background', name: 'Ember', description: 'A fire that has burned low.', price: gems(200), rotation: null },
  { id: 'night-sky', kind: 'background', name: 'Night sky', description: 'Stars over dark blue.', price: gems(250), rotation: null },
  { id: 'aurora', kind: 'background', name: 'Aurora', description: 'Green and violet curtains that drift.', price: shards(60), rotation: 'daily', animated: true },
  { id: 'starfall', kind: 'background', name: 'Starfall', description: 'Stars falling slowly through the night.', price: shards(80), rotation: 'daily', animated: true },
  { id: 'koi', kind: 'background', name: 'Koi pond', description: 'Rippling water, lit from above.', price: shards(70), rotation: 'daily', animated: true },
  { id: 'neon-city', kind: 'background', name: 'Neon city', description: 'A grid of light that never stops moving.', price: shards(160), rotation: 'monthly', animated: true },
  { id: 'cherry-storm', kind: 'background', name: 'Cherry storm', description: 'Petals in the wind, all month long.', price: shards(200), rotation: 'monthly', animated: true },

  // Frames around the picture
  { id: 'none', kind: 'frame', name: 'No frame', description: '', price: null, rotation: null },
  { id: 'ring', kind: 'frame', name: 'Ring', description: 'A thin ring in your accent.', price: null, rotation: null },
  { id: 'gold', kind: 'frame', name: 'Gold', description: 'A polished gold ring.', price: gems(120), rotation: null },
  { id: 'petal', kind: 'frame', name: 'Petals', description: 'A ring of pink petals.', price: gems(120), rotation: null },
  { id: 'ice', kind: 'frame', name: 'Ice', description: 'Cold, pale and sharp.', price: gems(120), rotation: null },
  { id: 'rainbow', kind: 'frame', name: 'Rainbow', description: 'A ring of colour that turns.', price: shards(50), rotation: 'daily', animated: true },
  { id: 'holo', kind: 'frame', name: 'Hologram', description: 'Shimmers as it turns.', price: shards(60), rotation: 'daily', animated: true },
  { id: 'stardust', kind: 'frame', name: 'Stardust', description: 'A ring that sparkles and pulses.', price: shards(150), rotation: 'monthly', animated: true },

  // Card styles
  { id: 'solid', kind: 'cardStyle', name: 'Solid', description: 'The cards of the app.', price: null, rotation: null },
  { id: 'glass', kind: 'cardStyle', name: 'Glass', description: 'See-through and blurred.', price: gems(100), rotation: null },
  { id: 'outline', kind: 'cardStyle', name: 'Outline', description: 'Only a line around them.', price: gems(100), rotation: null },
  { id: 'paper', kind: 'cardStyle', name: 'Paper', description: 'Warm paper with dark ink.', price: gems(120), rotation: null },
  { id: 'neon', kind: 'cardStyle', name: 'Neon', description: 'A glowing edge.', price: shards(50), rotation: 'daily', animated: true },
  { id: 'holo-card', kind: 'cardStyle', name: 'Holographic', description: 'A foil edge that shifts as you look.', price: shards(70), rotation: 'daily', animated: true },
  { id: 'gilded', kind: 'cardStyle', name: 'Gilded', description: 'Gold edges with a slow shimmer.', price: shards(140), rotation: 'monthly', animated: true },

  // Titles
  { id: 'learner', kind: 'title', name: 'Learner', description: '', price: null, rotation: null, text: 'Learner' },
  { id: 'word-collector', kind: 'title', name: 'Word Collector', description: '', price: gems(80), rotation: null, text: 'Word Collector' },
  { id: 'night-owl', kind: 'title', name: 'Night Owl', description: '', price: gems(80), rotation: null, text: 'Night Owl' },
  { id: 'kanji-hunter', kind: 'title', name: 'Kanji Hunter', description: '', price: gems(80), rotation: null, text: 'Kanji Hunter' },
  { id: 'bookworm', kind: 'title', name: 'Bookworm', description: '', price: gems(80), rotation: null, text: 'Bookworm' },
  { id: 'sakura-scholar', kind: 'title', name: 'Sakura Scholar', description: '', price: shards(40), rotation: 'daily', text: 'Sakura Scholar' },
  { id: 'moonlit-sage', kind: 'title', name: 'Moonlit Sage', description: '', price: shards(40), rotation: 'daily', text: 'Moonlit Sage' },
  { id: 'legend', kind: 'title', name: 'Legend', description: '', price: shards(200), rotation: 'monthly', text: '★ Legend ★' },
  { id: 'green-flag', kind: 'title', name: 'Green flag', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Green flag 🟢' },
  { id: 'six-seven', kind: 'title', name: '6-7', description: 'Internet slang.', price: gems(60), rotation: null, text: '6-7' },
  { id: 'no-cap', kind: 'title', name: 'No cap', description: 'Internet slang.', price: gems(60), rotation: null, text: 'no cap' },
  { id: 'skill-issue', kind: 'title', name: 'Skill issue', description: 'Internet slang.', price: gems(60), rotation: null, text: 'skill issue' },
  { id: 'npc', kind: 'title', name: 'NPC', description: 'Internet slang.', price: gems(60), rotation: null, text: 'NPC' },
  { id: 'touch-grass', kind: 'title', name: 'Touch grass', description: 'Internet slang.', price: gems(60), rotation: null, text: 'touch grass' },
  { id: 'rizzler', kind: 'title', name: 'Rizzler', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Certified rizzler' },
  { id: 'goated', kind: 'title', name: 'Goated', description: 'Internet slang.', price: gems(60), rotation: null, text: 'GOATed' },
  { id: 'based', kind: 'title', name: 'Based', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Based' },
  { id: 'chronically-online', kind: 'title', name: 'Chronically online', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Chronically online' },
  { id: 'big-brain', kind: 'title', name: 'Big brain', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Big brain' },
  { id: 'built-different', kind: 'title', name: 'Built different', description: 'Internet slang.', price: gems(60), rotation: null, text: 'Built different' },
  { id: 'aura-farmer', kind: 'title', name: 'Aura farmer', description: 'Internet slang.', price: shards(40), rotation: 'daily', text: '+1000 aura' },
  { id: 'lowkey-genius', kind: 'title', name: 'Lowkey genius', description: 'Internet slang.', price: shards(40), rotation: 'daily', text: 'lowkey a genius' },
  { id: 'main-character', kind: 'title', name: 'Main character', description: 'Internet slang.', price: shards(40), rotation: 'daily', text: 'Main character' },
  { id: 'delulu', kind: 'title', name: 'Delulu', description: 'Internet slang.', price: shards(40), rotation: 'daily', text: 'delulu (solulu)' },
  { id: 'cooked', kind: 'title', name: 'Cooked', description: 'Internet slang.', price: shards(40), rotation: 'daily', text: 'we are so cooked' },
  { id: 'sigma', kind: 'title', name: 'Sigma', description: 'Internet slang.', price: shards(150), rotation: 'monthly', text: 'Sigma 🐺' },

  // More room
  { id: 'showcase-4', kind: 'showcaseSlot', name: 'Fourth gallery slot', description: 'One more splash art on each splash gallery card.', price: gems(120), rotation: null },
  { id: 'showcase-5', kind: 'showcaseSlot', name: 'Fifth gallery slot', description: 'Needs the fourth.', price: gems(250), rotation: null },
  { id: 'showcase-6', kind: 'showcaseSlot', name: 'Sixth gallery slot', description: 'Needs the fifth.', price: gems(500), rotation: null },
  { id: 'card-5', kind: 'cardSlot', name: 'Fifth card', description: 'One more card on your profile.', price: gems(200), rotation: null },
  { id: 'card-6', kind: 'cardSlot', name: 'Sixth card', description: 'Needs the fifth.', price: gems(400), rotation: null },
];

export const cosmeticById = (id: string): Cosmetic | undefined => COSMETICS.find((c) => c.id === id);

export const KIND_LABEL: Record<CosmeticKind, string> = {
  background: 'Backgrounds',
  frame: 'Frames',
  cardStyle: 'Card styles',
  title: 'Titles',
  showcaseSlot: 'Gallery slots',
  cardSlot: 'Card slots',
};

/** What the profile has before anything is bought. */
export const BASE_SHOWCASE_SLOTS = 3;
export const BASE_CARDS = 4;
export const MAX_STATS_PER_CARD = 8;
