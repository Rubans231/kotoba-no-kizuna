import { REEL } from './reel';

/**
 * The reveal after a pull: silhouettes go by on a reel, in time with its
 * sound (reel.wav, whose ticks are REEL), and it stops on the one pulled.
 * Her silhouette fills in, then her splash art takes the screen.
 */

export interface RevealTimeline {
  /** When the reel stops on her (s). */
  stop: number;
  /** Her silhouette fills in with colour. */
  fill: number;
  /** Her splash art takes the screen. */
  splash: number;
  /** The end. */
  total: number;
}

/** The rarer, the longer her splash art stays. */
export function revealTimeline(rarity: 3 | 4 | 5 | null): RevealTimeline {
  const stop = REEL.stop;
  const fill = stop + 0.35;
  const splash = fill + 0.55;
  const hold = rarity === 5 ? 3.6 : rarity === 4 ? 2.8 : 2.2;
  return { stop, fill, splash, total: splash + hold };
}

/** Which tick of the reel is showing at `t` seconds; -1 before the first. */
export function tickAt(t: number, ticks: readonly number[] = REEL.ticks): number {
  let k = -1;
  while (k + 1 < ticks.length && ticks[k + 1] <= t) k++;
  return k;
}

/**
 * Who is on the reel at each tick: the others, shuffled, never the same one
 * twice in a row, and her on the last tick. With nobody else, only her.
 */
export function reelOrder(others: string[], pulled: string, ticks: number = REEL.ticks.length, random: () => number = Math.random): string[] {
  const pool = [...new Set(others.filter((id) => id !== pulled))];
  if (pool.length === 0) return Array.from({ length: ticks }, () => pulled);
  const order: string[] = [];
  let bag: string[] = [];
  for (let k = 0; k < ticks - 1; k++) {
    if (bag.length === 0) {
      bag = [...pool];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // A new round of the bag mustn't start with the one just shown.
      if (bag.length > 1 && bag[bag.length - 1] === order.at(-1)) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    order.push(bag.pop()!);
  }
  // Just before her, someone else, so that she arrives.
  if (order.at(-1) === pulled && pool.length) order[order.length - 1] = pool[0];
  order.push(pulled);
  return order;
}

/** What the featured five-star says while the reel spins for her. */
const LINES = [
  'You called for me? Then here I am. Let us learn together!',
  "I had a feeling it would be you. I'm yours from today.",
  "Found you! Don't you dare let me go now.",
  'Hello again, or is it nice to meet you? Either way, I am here.',
];

export function summonLine(random: () => number = Math.random): string {
  return LINES[Math.floor(random() * LINES.length)];
}
