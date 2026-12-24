/**
 * How long the parts of the 3D scenes last, in seconds. Shared by the scenes
 * (which draw them) and the components (which wait for them and play the
 * sounds at the right moment).
 */

export interface RevealTiming {
  /** The crystal charges up until it bursts, at this time. */
  charge: number;
  /** When the colour turns to the true rarity's: a tease, for the rarer ones. */
  tease: number | null;
  /** The whole reveal, after which it ends by itself. */
  total: number;
}

export const REVEAL_TIMING: Record<3 | 4 | 5, RevealTiming> = {
  3: { charge: 0.95, tease: null, total: 2.7 },
  4: { charge: 1.3, tease: 0.8, total: 3.6 },
  5: { charge: 2.0, tease: 1.15, total: 5.0 },
};

/** Not a companion (gems, an item): a short sparkle behind the card. */
export const ITEM_REVEAL_S = 1.9;

/** The colours of each rarity, as in the 2D reveal. */
export const RARITY_HEX: Record<3 | 4 | 5, number> = { 3: 0x8ab4f8, 4: 0xc58cff, 5: 0xffc94d };
