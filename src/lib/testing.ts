import type { UserProfile } from '../core/types/database';

/**
 * While the summon animations are tried out: a development run (pnpm tauri dev)
 * starts with plenty of shards and gems. Not in a built app. Delete this file
 * and its use in App.tsx when the animations are done.
 */
export const TESTING_CURRENCY = 999_999;

export function withTestingCurrency(profile: UserProfile): UserProfile {
  if (!import.meta.env.DEV) return profile;
  return { ...profile, shards: Math.max(profile.shards, TESTING_CURRENCY), gems: Math.max(profile.gems, TESTING_CURRENCY) };
}
