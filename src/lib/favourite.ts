import { useBoundStore } from '../store/useBoundStore';
import type { CompanionInstance } from '../core/types/database';
import { upsertCompanion } from './db';
import { requestGeneration } from './generation/queue';

/**
 * The player's favourite companion: one at most (`isFavorite`, saved with
 * her). She stands on the profile, greets on the home page and cheers in
 * reviews (src/lib/cheers.ts). Chosen with the heart on her card, in her
 * chat, or on the profile.
 */

export function favouriteOf(companions: Record<string, CompanionInstance>): CompanionInstance | null {
  return Object.values(companions).find((c) => c.isFavorite) ?? null;
}

export function useFavourite(): CompanionInstance | null {
  return useBoundStore((s) => favouriteOf(s.companions));
}

/** Makes her the favourite (the one before stops being it), or, with null, nobody. */
export function setFavourite(instanceId: string | null): void {
  const { companions, setCompanions } = useBoundStore.getState();
  const changed: CompanionInstance[] = [];
  const next = Object.values(companions).map((c) => {
    const isFavorite = c.instanceId === instanceId;
    if (c.isFavorite === isFavorite) return c;
    const updated = { ...c, isFavorite };
    changed.push(updated);
    return updated;
  });
  if (changed.length === 0) return;
  setCompanions(next);
  for (const c of changed) void upsertCompanion(c);
  // Her lines, voice and poses: now, not at the queue's next look in five minutes.
  requestGeneration();
}

/** The heart: makes her the favourite, or, if she is, nobody. */
export function toggleFavourite(instanceId: string): void {
  const isFavourite = useBoundStore.getState().companions[instanceId]?.isFavorite;
  setFavourite(isFavourite ? null : instanceId);
}
