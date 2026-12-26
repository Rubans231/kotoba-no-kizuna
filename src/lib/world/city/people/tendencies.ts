/**
 * What the player tends to do in the city, and what the city makes of it.
 * Every happening the player causes is counted (helping, giving, taking,
 * littering, tidying up, chatting, running about, bumping into people...),
 * overall and by district, with where they like to linger. From it comes a
 * reputation: how kind, mischievous, sociable, lively and curious they are,
 * and how well known in each district. People greet, trust, avoid or ask
 * the player by it, and the director (director.ts) picks what happens next
 * by it. Kept per subject (settings.world.tendencies). Pure.
 */

/** What the player did, as counted. */
export type Deed =
  | 'helped'
  | 'gave'
  | 'returned'
  | 'took'
  | 'kept'
  | 'littered'
  | 'binned'
  | 'cleaned'
  | 'talked'
  | 'waved'
  | 'bumped'
  | 'hit'
  | 'kicked'
  | 'ran'
  | 'jumped'
  | 'inRoad'
  | 'sat'
  | 'bought'
  | 'knocked'
  | 'wished'
  | 'petted'
  | 'followed'
  | 'guided'
  | 'declined'
  | 'explored'
  | 'warned'
  | 'fined'
  | 'arrested'
  | 'hurt'
  | 'punched'
  | 'stole'
  | 'caught';

export interface Tendencies {
  /** Deeds overall, with recent ones counting more (halved every so often). */
  deeds: Partial<Record<Deed, number>>;
  /** By district (its place in plan.districts; -1 outside any): deeds there, and seconds spent. */
  districts: Record<string, { deeds: Partial<Record<Deed, number>>; seconds: number }>;
  /** Where they linger: a thing's number, seconds there (a bench, a machine...). */
  spots: Record<string, number>;
  /** Seconds in the city in all. */
  seconds: number;
}

export const NO_TENDENCIES: Tendencies = { deeds: {}, districts: {}, spots: {}, seconds: 0 };

export interface Reputation {
  /** 0 to 1 each. */
  kind: number;
  mischief: number;
  social: number;
  lively: number;
  curious: number;
  generous: number;
}

/** How much a deed weighs in each side of the reputation. */
const WEIGHT: Partial<Record<Deed, Partial<Reputation>>> = {
  helped: { kind: 1.2 },
  gave: { generous: 1, kind: 0.4 },
  returned: { kind: 1 },
  guided: { kind: 1 },
  cleaned: { kind: 0.5 },
  binned: { kind: 0.15 },
  took: { mischief: 1 },
  kept: { mischief: 1.5 },
  littered: { mischief: 0.6 },
  bumped: { mischief: 0.3, lively: 0.3 },
  hit: { mischief: 1.2 },
  kicked: { mischief: 0.5, lively: 0.2 },
  inRoad: { mischief: 0.3, lively: 0.2 },
  talked: { social: 1 },
  waved: { social: 0.6 },
  petted: { social: 0.3, kind: 0.2 },
  ran: { lively: 0.1 },
  jumped: { lively: 0.15 },
  knocked: { curious: 0.4 },
  wished: { curious: 0.3 },
  explored: { curious: 0.3 },
  declined: { kind: -0.3 },
  warned: { mischief: 0.5 },
  fined: { mischief: 1.5 },
  arrested: { mischief: 3 },
  punched: { mischief: 3 },
  stole: { mischief: 1 },
  caught: { mischief: 2 },
};

/** A count that keeps growing reads as 0 to 1, half at `half`. */
const saturate = (v: number, half: number) => (v <= 0 ? 0 : v / (v + half));

function reputationOf(deeds: Partial<Record<Deed, number>>, half: number): Reputation {
  const sum: Reputation = { kind: 0, mischief: 0, social: 0, lively: 0, curious: 0, generous: 0 };
  for (const [deed, n] of Object.entries(deeds) as [Deed, number][]) {
    for (const [side, w] of Object.entries(WEIGHT[deed] ?? {}) as [keyof Reputation, number][]) sum[side] += n * w;
  }
  const out = { ...sum };
  for (const side of Object.keys(out) as (keyof Reputation)[]) out[side] = saturate(sum[side], half);
  return out;
}

/** The player's name in the city, overall. Pure. */
export function reputation(t: Tendencies): Reputation {
  return reputationOf(t.deeds, 6);
}

/** In one district: what was done there counts most, the rest a little (word gets around). Pure. */
export function localReputation(t: Tendencies, district: number | null): Reputation & { known: number } {
  const here = t.districts[String(district ?? -1)];
  const local = reputationOf(here?.deeds ?? {}, 3);
  const all = reputation(t);
  const mix = (k: keyof Reputation) => local[k] * 0.7 + all[k] * 0.3;
  return { kind: mix('kind'), mischief: mix('mischief'), social: mix('social'), lively: mix('lively'), curious: mix('curious'), generous: mix('generous'), known: saturate(here?.seconds ?? 0, 300) };
}

/** Counts a deed, there. Pure: returns the new tendencies. */
export function record(t: Tendencies, deed: Deed, district: number | null, amount = 1): Tendencies {
  const key = String(district ?? -1);
  const here = t.districts[key] ?? { deeds: {}, seconds: 0 };
  return {
    ...t,
    deeds: { ...t.deeds, [deed]: (t.deeds[deed] ?? 0) + amount },
    districts: { ...t.districts, [key]: { ...here, deeds: { ...here.deeds, [deed]: (here.deeds[deed] ?? 0) + amount } } },
  };
}

/** Time spent, there, and maybe at a spot. Mutates: called every frame. */
export function spend(t: Tendencies, seconds: number, district: number | null, spot: number | null): void {
  t.seconds += seconds;
  const key = String(district ?? -1);
  const here = (t.districts[key] ??= { deeds: {}, seconds: 0 });
  here.seconds += seconds;
  if (spot !== null) t.spots[spot] = (t.spots[spot] ?? 0) + seconds;
}

/** Old deeds fade: every count and time shrinks (call now and then, e.g. each ten minutes played). Pure. */
export function fade(t: Tendencies, keep = 0.85): Tendencies {
  const shrink = (d: Partial<Record<Deed, number>>) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, (v ?? 0) * keep]).filter(([, v]) => (v as number) > 0.05));
  return {
    deeds: shrink(t.deeds),
    districts: Object.fromEntries(Object.entries(t.districts).map(([k, v]) => [k, { deeds: shrink(v.deeds), seconds: v.seconds * keep }])),
    spots: Object.fromEntries(Object.entries(t.spots).map(([k, v]) => [k, v * keep]).filter(([, v]) => (v as number) > 5)),
    seconds: t.seconds,
  };
}

/** The spot where the player lingers most, if they do (over a minute). Pure. */
export function favouriteSpot(t: Tendencies): number | null {
  let best: number | null = null;
  let most = 60;
  for (const [spot, seconds] of Object.entries(t.spots)) {
    if (seconds > most) [best, most] = [Number(spot), seconds];
  }
  return best;
}
