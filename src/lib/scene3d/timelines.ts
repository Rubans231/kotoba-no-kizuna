/**
 * How long the parts of the 3D scenes last, in seconds. The reveal's own
 * timeline is src/lib/summon/reveal.ts (it keeps to the reel's sound).
 */

/** Not a companion (gems, an item): a short sparkle behind the card. */
export const ITEM_REVEAL_S = 1.9;

/** The colours of each rarity, as in the 2D reveal. */
export const RARITY_HEX: Record<3 | 4 | 5, number> = { 3: 0x8ab4f8, 4: 0xc58cff, 5: 0xffc94d };
