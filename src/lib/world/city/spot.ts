import { SIZE } from './plan';

/**
 * Where the player was in a city when they left it, to start there next
 * time: kept per subject, with the city's seed (another city, the spawn
 * again). Pure.
 */

export interface KeptSpot {
  seed: number;
  x: number;
  z: number;
  /** Which way they faced: 0 is south (+z). */
  facing: number;
}

export type KeptSpots = Record<string, KeptSpot>;

/** Where to start in this city, if the player left it somewhere; `free`: whether one can stand there. Pure. */
export function keptSpot(kept: KeptSpots | undefined, subjectId: string, seed: number, free: (x: number, z: number) => boolean = () => true): KeptSpot | null {
  const spot = kept?.[subjectId];
  if (!spot || spot.seed !== seed) return null;
  if (![spot.x, spot.z, spot.facing].every(Number.isFinite)) return null;
  if (Math.abs(spot.x) > SIZE / 2 || Math.abs(spot.z) > SIZE / 2) return null;
  return free(spot.x, spot.z) ? spot : null;
}

/** The spots with this one kept; the same object if it hardly moved (not worth saving). Pure. */
export function keepSpot(kept: KeptSpots | undefined, subjectId: string, spot: KeptSpot): KeptSpots {
  const was = kept?.[subjectId];
  const round = (v: number) => Math.round(v * 100) / 100;
  const next = { seed: spot.seed, x: round(spot.x), z: round(spot.z), facing: round(spot.facing) };
  if (was && kept && was.seed === next.seed && Math.hypot(was.x - next.x, was.z - next.z) < 0.5 && Math.abs(was.facing - next.facing) < 0.2) return kept;
  return { ...kept, [subjectId]: next };
}
