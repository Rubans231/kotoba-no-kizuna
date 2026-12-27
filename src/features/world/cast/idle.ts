/**
 * What someone does standing about: how they stand, changing now and then,
 * and small things done with the hands. Data and timing only; figure.ts moves
 * the body. Pure.
 */

/** Where a foot rests, from below the middle of the body: to its own side, ahead, and turned out. */
export interface FootRest {
  aside: number;
  ahead: number;
  out: number;
}

/** What an arm does meanwhile: hang, a hand on the hip, or both behind the back. */
export type ArmRest = 'hang' | 'hip' | 'behind' | 'front';

export interface Stance {
  /** Over the left foot (+1) or the right (-1), how much. */
  weight: number;
  /** The hips and chest turned a little, to the left. */
  turn: number;
  left: FootRest;
  right: FootRest;
  leftArm: ArmRest;
  rightArm: ArmRest;
}

const near: FootRest = { aside: 0.078, ahead: 0, out: 0.12 };
export const STANCES = {
  easy: { weight: 0.85, turn: 0.08, left: { aside: 0.07, ahead: -0.015, out: 0.1 }, right: { aside: 0.125, ahead: 0.075, out: 0.42 }, leftArm: 'hang', rightArm: 'hang' },
  other: { weight: -0.8, turn: -0.1, left: { aside: 0.12, ahead: 0.06, out: 0.38 }, right: { aside: 0.07, ahead: -0.02, out: 0.1 }, leftArm: 'hang', rightArm: 'hang' },
  hip: { weight: -0.95, turn: -0.14, left: { aside: 0.135, ahead: 0.05, out: 0.45 }, right: { aside: 0.068, ahead: -0.02, out: 0.12 }, leftArm: 'hang', rightArm: 'hip' },
  behind: { weight: 0.15, turn: 0, left: { ...near, aside: 0.062 }, right: { ...near, aside: 0.062, ahead: 0.02 }, leftArm: 'behind', rightArm: 'behind' },
  neat: { weight: 0.2, turn: 0.04, left: { ...near, aside: 0.055, out: 0.08 }, right: { ...near, aside: 0.055, ahead: 0.03, out: 0.12 }, leftArm: 'front', rightArm: 'front' },
  both: { weight: 0.1, turn: 0, left: { ...near, aside: 0.13, out: 0.3 }, right: { ...near, aside: 0.13, out: 0.3 }, leftArm: 'hip', rightArm: 'hip' },
} satisfies Record<string, Stance>;
export type StanceName = keyof typeof STANCES;

/** What is done now and then, and how long it takes, s. */
export const ACTS = { hair: 2.9, look: 4.6, stretch: 4.4, cuff: 3.2, heels: 2.4 } as const;
export type Act = keyof typeof ACTS;

/** How someone is when they stand about. */
export interface Manner {
  stances: StanceName[];
  acts: Act[];
  /** How much of a smile they wear, 0 to 1. */
  smile: number;
}

/** 0, up to 1 in `into` of the time, held, and back in `outOf`: as a hand moves, slow at both ends. */
export function during(t: number, into = 0.26, outOf = 0.3): number {
  const ease = (x: number) => {
    const s = Math.min(1, Math.max(0, x));
    return s * s * s * (s * (s * 6 - 15) + 10);
  };
  return ease(t / into) * (1 - ease((t - 1 + outOf) / outOf));
}

/** What they are at now. Ask `step` every frame; `busy` (walking, talking with the hands) ends it. */
export class Idling {
  stance: StanceName;
  act: Act | null = null;
  /** How far through the act, 0 to 1. */
  at = 0;
  private actIn: number;
  private stanceIn: number;
  private last: Act | null = null;
  private readonly manner: Manner;
  private readonly random: () => number;

  constructor(manner: Manner, random: () => number = Math.random) {
    this.manner = manner;
    this.random = random;
    this.stance = manner.stances[0];
    this.actIn = 5 + random() * 5;
    this.stanceIn = 7 + random() * 7;
  }

  step(dt: number, busy: boolean): void {
    const { manner, random } = this;
    if (busy) {
      this.act = null;
      this.actIn = 4.5 + random() * 5;
      return;
    }
    this.stanceIn -= dt;
    if (this.act) {
      this.at += dt / ACTS[this.act];
      if (this.at >= 1) this.act = null;
      return;
    }
    if (this.stanceIn < 0) {
      const others = manner.stances.filter((s) => s !== this.stance);
      if (others.length) this.stance = others[Math.floor(random() * others.length)];
      this.stanceIn = 8 + random() * 10;
      // Not both at once.
      this.actIn = Math.max(this.actIn, 2.5);
    }
    this.actIn -= dt;
    if (this.actIn < 0) {
      const others = manner.acts.filter((a) => a !== this.last);
      this.act = this.last = others[Math.floor(random() * others.length)] ?? manner.acts[0] ?? null;
      this.at = 0;
      this.actIn = 8 + random() * 10;
    }
  }

  /** Does this now. */
  begin(act: Act): void {
    this.act = this.last = act;
    this.at = 0;
  }

  /** How much of this act there is now. */
  of(act: Act, into?: number, outOf?: number): number {
    return this.act === act ? during(this.at, into, outOf) : 0;
  }
}
