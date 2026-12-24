import { BASE_CARDS, BASE_SHOWCASE_SLOTS, COSMETICS, cosmeticById } from '../data/cosmetics';
import type { Cosmetic, CosmeticKind } from '../data/cosmetics';
import type { ProfileSettings } from '../core/types/profile';
import { seeded } from './shop';

/** Fancy ones in the daily offers, and in the monthly ones. */
export const DAILY_COSMETICS = 2;
export const MONTHLY_COSMETICS = 2;

export const isFree = (item: Cosmetic): boolean => item.price === null;

export function owns(profile: Pick<ProfileSettings, 'owned'>, id: string): boolean {
  const item = cosmeticById(id);
  return !!item && (isFree(item) || profile.owned.includes(id));
}

/** What the player has for a kind: free ones and bought ones. */
export function ownedOf(profile: Pick<ProfileSettings, 'owned'>, kind: CosmeticKind): Cosmetic[] {
  return COSMETICS.filter((c) => c.kind === kind && owns(profile, c.id));
}

/** The one equipped, or the free one of that kind if it is not owned (after a reset, say). */
export function equipped(profile: Pick<ProfileSettings, 'owned'>, kind: 'background' | 'frame' | 'cardStyle' | 'title', id: string): Cosmetic {
  const chosen = cosmeticById(id);
  if (chosen && chosen.kind === kind && owns(profile, id)) return chosen;
  return COSMETICS.find((c) => c.kind === kind && isFree(c))!;
}

/** Slots are bought in order: the fifth needs the fourth. */
function slots(profile: Pick<ProfileSettings, 'owned'>, kind: 'showcaseSlot' | 'cardSlot', base: number): number {
  const items = COSMETICS.filter((c) => c.kind === kind);
  let count = base;
  for (const item of items) {
    if (!profile.owned.includes(item.id)) break;
    count++;
  }
  return count;
}

export const showcaseSlots = (profile: Pick<ProfileSettings, 'owned'>): number => slots(profile, 'showcaseSlot', BASE_SHOWCASE_SLOTS);
export const cardLimit = (profile: Pick<ProfileSettings, 'owned'>): number => slots(profile, 'cardSlot', BASE_CARDS);

/** Why a cosmetic can't be bought, or null. `prices` are what the player has. */
export function whyNotCosmetic(item: Cosmetic, profile: Pick<ProfileSettings, 'owned'>, wallet: { gems: number; shards: number }): string | null {
  if (!item.price) return 'Already yours';
  if (profile.owned.includes(item.id)) return 'You have it';
  if (item.kind === 'showcaseSlot' || item.kind === 'cardSlot') {
    const same = COSMETICS.filter((c) => c.kind === item.kind);
    const before = same[same.indexOf(item) - 1];
    if (before && !profile.owned.includes(before.id)) return `Needs "${before.name}" first`;
  }
  if (wallet[item.price.currency] < item.price.amount) return `Not enough ${item.price.currency}`;
  return null;
}

/** Permanent ones that are for sale: always, until bought. */
export const permanentCosmetics = (): Cosmetic[] => COSMETICS.filter((c) => c.price && !c.rotation);

function pick(pool: Cosmetic[], count: number, seed: string): Cosmetic[] {
  const random = seeded(seed);
  const list = [...pool];
  for (let i = 0; i < Math.min(count, list.length); i++) {
    const j = i + Math.floor(random() * (list.length - i));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.slice(0, count);
}

/** The fancy ones in the shop on a study day: the same all day. */
export function dailyCosmetics(day: string): Cosmetic[] {
  return pick(COSMETICS.filter((c) => c.rotation === 'daily'), DAILY_COSMETICS, `cosmetics:${day}`);
}

/** The fancy ones in the shop in a month (YYYY-MM). */
export function monthlyCosmetics(month: string): Cosmetic[] {
  return pick(COSMETICS.filter((c) => c.rotation === 'monthly'), MONTHLY_COSMETICS, `cosmetics:${month}`);
}

/** Where a look can be had, for the player who clicks one they do not own. */
export type Availability =
  | { status: 'owned' }
  /** Bought here and now, from the profile. */
  | { status: 'buy'; where: string; until: 'day' | 'month' | null }
  /** For sale some days, not today. */
  | { status: 'later'; where: string }
  /** For sale, but something else is needed first. */
  | { status: 'needs'; where: string; first: string };

export function availability(item: Cosmetic, profile: Pick<ProfileSettings, 'owned'>, day: string): Availability {
  if (owns(profile, item.id)) return { status: 'owned' };
  if (item.kind === 'showcaseSlot' || item.kind === 'cardSlot') {
    const same = COSMETICS.filter((c) => c.kind === item.kind);
    const before = same[same.indexOf(item) - 1];
    if (before && !profile.owned.includes(before.id)) return { status: 'needs', where: 'Always on sale', first: before.name };
  }
  if (!item.rotation) return { status: 'buy', where: 'Always on sale', until: null };
  const now = item.rotation === 'daily' ? dailyCosmetics(day) : monthlyCosmetics(day.slice(0, 7));
  if (now.some((c) => c.id === item.id)) {
    return { status: 'buy', where: item.rotation === 'daily' ? 'On sale today only' : 'On sale this month only', until: item.rotation === 'daily' ? 'day' : 'month' };
  }
  const pool = COSMETICS.filter((c) => c.rotation === item.rotation).length;
  const per = item.rotation === 'daily' ? DAILY_COSMETICS : MONTHLY_COSMETICS;
  return {
    status: 'later',
    where: `A fancy look that rotates: ${per} of ${pool} are on sale each ${item.rotation === 'daily' ? 'day' : 'month'}. Not today; check back.`,
  };
}

/** The classes that give a box of the sidebar the player's card style; empty for the plain one. */
export function cardStyleClasses(profile: Pick<ProfileSettings, 'owned' | 'cardStyle'>): string {
  const id = equipped(profile, 'cardStyle', profile.cardStyle).id;
  return id === 'solid' ? '' : `profile--card pf-card--${id}`;
}

/** The background class id for the sidebar's profile button; null keeps the app's accent (free backgrounds, splash arts). */
export function sidebarBackground(profile: Pick<ProfileSettings, 'owned' | 'background'>, override?: string): string | null {
  const id = override ?? (profile.background.startsWith('splash:') ? '' : equipped(profile, 'background', profile.background).id);
  const item = cosmeticById(id);
  return item && item.kind === 'background' && !isFree(item) ? item.id : null;
}
