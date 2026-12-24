import { COSMETICS } from '../../data/cosmetics';
import type { Cosmetic } from '../../data/cosmetics';
import { owns } from '../cosmetics';

/** What the Random banner gives when the player loses the duel: something to wear on the profile. */
export const CONSOLATION_KINDS: readonly Cosmetic['kind'][] = ['background', 'frame', 'cardStyle', 'title'];
/** When there is nothing left to give. */
export const CONSOLATION_GEMS = 20;

/** The looks the player doesn't have, that are always on sale (the rotating ones stay special). */
export function consolationPool(profile: { owned: string[] }): Cosmetic[] {
  return COSMETICS.filter((c) => c.price && !c.rotation && CONSOLATION_KINDS.includes(c.kind) && !owns(profile, c.id));
}

/** One of the pool, or null if the player has them all. */
export function pickConsolation(profile: { owned: string[] }, random: () => number = Math.random): Cosmetic | null {
  const pool = consolationPool(profile);
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}
