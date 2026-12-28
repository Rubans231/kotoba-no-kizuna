import { track } from './keys';
import type { Curve, Key } from './keys';

/**
 * What someone does standing about: how they stand, changing now and then,
 * and small things they do, keyed part by part: before a hand goes up the body
 * gives a little the other way, and when it comes down everything settles
 * after it. Data and timing only; figure.ts moves the body. Pure.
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
  easy: { weight: 0.85, turn: 0.08, left: { aside: 0.07, ahead: -0.015, out: 0.1 }, right: { aside: 0.12, ahead: 0.115, out: 0.4 }, leftArm: 'hang', rightArm: 'hang' },
  other: { weight: -0.8, turn: -0.1, left: { aside: 0.115, ahead: 0.1, out: 0.36 }, right: { aside: 0.07, ahead: -0.02, out: 0.1 }, leftArm: 'hang', rightArm: 'hang' },
  hip: { weight: -0.95, turn: -0.14, left: { aside: 0.135, ahead: 0.09, out: 0.45 }, right: { aside: 0.068, ahead: -0.02, out: 0.12 }, leftArm: 'hang', rightArm: 'hip' },
  behind: { weight: 0.15, turn: 0, left: { ...near, aside: 0.062 }, right: { ...near, aside: 0.062, ahead: 0.02 }, leftArm: 'behind', rightArm: 'behind' },
  neat: { weight: 0.2, turn: 0.04, left: { ...near, aside: 0.055, out: 0.08 }, right: { ...near, aside: 0.055, ahead: 0.03, out: 0.12 }, leftArm: 'front', rightArm: 'front' },
  both: { weight: 0.1, turn: 0, left: { ...near, aside: 0.13, out: 0.3 }, right: { ...near, aside: 0.13, out: 0.3 }, leftArm: 'hip', rightArm: 'hip' },
} satisfies Record<string, Stance>;
export type StanceName = keyof typeof STANCES;

/** What is done now and then, and how long it takes, s. */
export const ACTS = { hair: 3.6, look: 5.4, stretch: 5.2, cuff: 3.8, heels: 3, sway: 5 } as const;
export type Act = keyof typeof ACTS;

/** What an act moves. `hand`: the hands to where they do it, 0 to 1; the rest are radians (turns to their left, leans to their left side down), `side`, `dip` metres, and `toes` how far up on them, 0 to 1. */
export type Channel = 'hand' | 'side' | 'dip' | 'toes' | 'bend' | 'turn' | 'lean' | 'shrug' | 'nod' | 'look' | 'tilt';

const still: Key = [0, 0];
const end: Key = [1, 0];
const MOVES: Record<Act, Partial<Record<Channel, Curve>>> = {
  // The head goes to the hand, the hand through the hair and out behind the ear; a small toss to finish.
  hair: {
    hand: track([still, [0.06, 0], [0.25, 1], [0.66, 1], [0.9, 0], end]),
    side: track([still, [0.1, 0.006], [0.34, -0.016], [0.7, -0.012], [0.86, 0.004], end]),
    bend: track([still, [0.09, 0.03], [0.3, -0.03], [0.62, -0.045], [0.84, 0.015], end]),
    turn: track([still, [0.12, 0.03], [0.34, -0.07], [0.66, -0.05], [0.86, 0.02], end]),
    lean: track([still, [0.1, 0.012], [0.32, -0.05], [0.66, -0.035], [0.88, 0.01], end]),
    nod: track([still, [0.08, 0.03], [0.28, 0.13], [0.5, 0.06], [0.68, -0.1], [0.82, 0.03], end]),
    look: track([still, [0.1, 0.05], [0.3, -0.2], [0.52, -0.12], [0.68, 0.17], [0.84, 0.05], end]),
    tilt: track([still, [0.1, 0.03], [0.3, -0.17], [0.52, -0.13], [0.68, 0.1], [0.84, -0.03], end]),
  },
  // The eyes, the head, and then the shoulders: one way, a second look, and the other.
  look: {
    side: track([still, [0.2, 0.014], [0.42, 0.012], [0.66, -0.018], [0.82, -0.012], end]),
    turn: track([still, [0.06, -0.015], [0.22, 0.13], [0.34, 0.16], [0.44, 0.1], [0.62, -0.17], [0.78, -0.14], [0.94, 0.01], end]),
    lean: track([still, [0.24, -0.025], [0.44, -0.012], [0.66, 0.03], [0.82, 0.018], end]),
    bend: track([still, [0.3, 0.035], [0.5, 0], [0.7, -0.02], end]),
    nod: track([still, [0.07, 0.05], [0.17, -0.03], [0.28, 0.04], [0.36, -0.01], [0.48, 0.06], [0.6, -0.06], [0.74, -0.02], [0.88, 0.04], end]),
    look: track([still, [0.04, -0.03], [0.15, 0.58], [0.24, 0.54], [0.31, 0.74], [0.4, 0.7], [0.56, -0.6], [0.66, -0.55], [0.76, -0.62], [0.92, 0.04], end]),
    tilt: track([still, [0.16, -0.06], [0.33, 0.05], [0.46, 0.02], [0.58, 0.09], [0.76, 0.05], [0.9, -0.02], end]),
  },
  // Down a little, up on the toes with the back arched, over to one side and the other, and all of it let go.
  stretch: {
    hand: track([still, [0.08, 0], [0.3, 1], [0.7, 1], [0.88, 0], end]),
    dip: track([still, [0.09, 0.026], [0.24, -0.002], [0.7, 0], [0.83, 0.03], [0.93, 0.006], end]),
    toes: track([still, [0.2, 0], [0.36, 0.5], [0.62, 0.42], [0.76, 0], end]),
    side: track([still, [0.4, 0], [0.5, 0.018], [0.64, -0.018], [0.78, 0], end]),
    bend: track([still, [0.09, 0.12], [0.34, -0.2], [0.64, -0.17], [0.84, 0.11], [0.94, -0.01], end]),
    lean: track([still, [0.32, 0], [0.47, 0.12], [0.63, -0.12], [0.78, 0], end]),
    shrug: track([still, [0.1, -0.05], [0.32, 0.34], [0.68, 0.32], [0.85, -0.07], [0.94, 0.01], end]),
    nod: track([still, [0.1, 0.13], [0.36, -0.2], [0.64, -0.15], [0.85, 0.16], [0.95, 0], end]),
    tilt: track([still, [0.34, 0], [0.48, -0.1], [0.64, 0.1], [0.8, 0], end]),
  },
  // The arm up before her, the cuff tugged twice, a look at it.
  cuff: {
    hand: track([still, [0.05, 0], [0.24, 1], [0.74, 1], [0.93, 0], end]),
    side: track([still, [0.24, -0.014], [0.76, -0.01], end]),
    bend: track([still, [0.07, -0.02], [0.26, 0.07], [0.7, 0.05], [0.86, -0.015], end]),
    turn: track([still, [0.26, 0.07], [0.46, 0.1], [0.72, 0.06], [0.9, -0.015], end]),
    lean: track([still, [0.3, -0.02], [0.7, -0.012], end]),
    nod: track([still, [0.06, -0.03], [0.22, 0.3], [0.4, 0.34], [0.56, 0.27], [0.7, 0.33], [0.86, -0.03], end]),
    look: track([still, [0.24, 0.14], [0.7, 0.16], [0.88, -0.03], end]),
    tilt: track([still, [0.26, 0.06], [0.52, -0.05], [0.72, 0.02], end]),
  },
  // Up on the toes and down, twice, the second time higher.
  heels: {
    dip: track([still, [0.1, 0.014], [0.3, -0.002], [0.47, 0.014], [0.66, -0.003], [0.85, 0.02], [0.94, 0], end]),
    toes: track([still, [0.12, 0], [0.3, 0.65], [0.45, 0.04], [0.63, 1], [0.74, 0.92], [0.86, 0], end]),
    bend: track([still, [0.1, 0.04], [0.3, -0.04], [0.47, 0.03], [0.66, -0.065], [0.86, 0.05], end]),
    shrug: track([still, [0.12, -0.02], [0.3, 0.05], [0.47, 0], [0.66, 0.1], [0.87, -0.03], end]),
    nod: track([still, [0.1, 0.05], [0.3, -0.04], [0.47, 0.04], [0.66, -0.07], [0.86, 0.07], end]),
    tilt: track([still, [0.3, 0.05], [0.66, -0.07], end]),
  },
  // To a tune only they hear: from hip to hip, the shoulders after it the other way.
  sway: {
    side: track([still, [0.12, 0.048], [0.3, -0.058], [0.48, 0.061], [0.66, -0.058], [0.84, 0.032], end]),
    dip: track([still, [0.06, 0.006], [0.12, 0], [0.21, 0.021], [0.3, 0], [0.39, 0.021], [0.48, 0], [0.57, 0.021], [0.66, 0], [0.75, 0.017], [0.84, 0], end]),
    turn: track([still, [0.15, 0.075], [0.33, -0.105], [0.51, 0.105], [0.69, -0.09], [0.87, 0.03], end]),
    lean: track([still, [0.16, 0.081], [0.34, -0.099], [0.52, 0.099], [0.7, -0.09], [0.88, 0.036], end]),
    shrug: track([still, [0.2, 0.03], [0.3, 0], [0.4, 0.035], [0.5, 0], [0.6, 0.035], [0.72, 0], end]),
    nod: track([still, [0.08, 0.03], [0.2, -0.03], [0.29, 0.04], [0.39, -0.03], [0.47, 0.04], [0.57, -0.03], [0.65, 0.04], [0.8, -0.01], end]),
    tilt: track([still, [0.18, -0.12], [0.36, 0.15], [0.54, -0.15], [0.72, 0.12], [0.9, -0.03], end]),
  },
};

/** How someone is when they stand about. */
export interface Manner {
  stances: StanceName[];
  acts: Act[];
  /** How much of a smile they wear, 0 to 1. */
  smile: number;
  /** How much they make of it with their hips, walking and standing: 1 is a catwalk. */
  sway: number;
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
  /** What was broken off, as it fades. */
  private broken: { act: Act; at: number; left: number } | null = null;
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
    if (this.broken && (this.broken.left -= dt / LET_GO) <= 0) this.broken = null;
    if (busy) {
      if (this.act) this.broken = { act: this.act, at: this.at, left: 1 };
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

  /** What they are at does this to a part of them now; `of`: only if it is this act. */
  move(channel: Channel, of?: Act): number {
    const { act, at, broken } = this;
    const now = act && (!of || of === act) ? (MOVES[act][channel]?.(at) ?? 0) : 0;
    if (!broken || (of && of !== broken.act)) return now;
    return now + (MOVES[broken.act][channel]?.(broken.at) ?? 0) * broken.left * broken.left * (3 - 2 * broken.left);
  }
}

/** What is broken off is let go in this long, s. */
const LET_GO = 0.22;
