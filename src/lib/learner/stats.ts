/**
 * When a difference between two groups is real rather than chance. Every
 * statement the app makes about how the player learns has to pass this.
 */

/** Fewer than this in either group says nothing. */
export const MIN_GROUP = 30;
/** Two-sided z for 99%: a difference this unlikely by chance. */
export const Z_CONFIDENT = 2.58;
/** Smaller differences aren't worth acting on, even when certain. */
export const MIN_DIFFERENCE = 0.08;

export interface Group {
  /** How many times it happened. */
  hits: number;
  /** Out of how many. */
  total: number;
}

export const rate = (group: Group) => (group.total ? group.hits / group.total : 0);

/** Two-proportion z-test: how many standard errors the rates are apart. */
export function zScore(a: Group, b: Group): number {
  if (a.total === 0 || b.total === 0) return 0;
  const pooled = (a.hits + b.hits) / (a.total + b.total);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / a.total + 1 / b.total));
  return error === 0 ? 0 : (rate(a) - rate(b)) / error;
}

/** Whether `a` and `b` differ enough, and certainly enough, to say so. */
export function confidentlyDifferent(a: Group, b: Group): boolean {
  return (
    a.total >= MIN_GROUP &&
    b.total >= MIN_GROUP &&
    Math.abs(rate(a) - rate(b)) >= MIN_DIFFERENCE &&
    Math.abs(zScore(a, b)) >= Z_CONFIDENT
  );
}

export const percent = (group: Group) => `${Math.round(rate(group) * 100)}%`;
