import { runningAt, sprintingAt } from './gait';
import { loop } from './keys';
import type { Curve, Key } from './keys';

/**
 * What the body does over the feet, keyed pose by pose for each gait: as a
 * foot lands (contact), takes the weight (down), the other passes it
 * (passing), and pushes off (up, or the flight of a run). The hips do it all;
 * the chest over them stays where it is, square to the way they go.
 *
 * - Walking is a catwalk, unhurried: each foot before the other, the hip over
 *   the leg that carries pushed out and up, the arms floating out beside her.
 * - Jogging, an arm folds as it comes forward, the hand up by the ribs, and
 *   opens out behind, away from the hip.
 * - Sprinting, they lean into it, with the same calm beat and far longer
 *   strides, the arms reaching ahead and behind.
 *
 * Turns are radians about the body's own axes: `turn` to their left (the left
 * side goes back), `roll` with the left side up, `fore` with the arm back. Pure.
 */

export interface Arm {
  /** At the shoulder: back (+), forward (-). */
  fore: number;
  away: number;
  /** About itself: the forearm in before the body (-). */
  turned: number;
  elbow: number;
  /** The hand left behind as the arm swings. */
  wrist: number;
  /** The hand turned out, away from the body. */
  hand: number;
}

export interface Pose {
  /** The hips: up, and to the left over the foot that carries, m. */
  y: number;
  x: number;
  turn: number;
  roll: number;
  /** The small of the back: the hips tipped forward as the leg pushes off behind. */
  tip: number;
  /** The chest, over the ground and not over the hips. */
  chestTurn: number;
  chestRoll: number;
  nod: number;
  left: Arm;
  right: Arm;
}

/** One step, the left foot's: from its landing (0) to the other's (1). The next is the same, or its mirror image. */
const both = (keys: Key[]): Curve => loop([...keys.map(([at, v]): Key => [at / 2, v]), ...keys.map(([at, v]): Key => [at / 2 + 0.5, v])]);
const mirrored = (keys: Key[]): Curve => loop([...keys.map(([at, v]): Key => [at / 2, v]), ...keys.map(([at, v]): Key => [at / 2 + 0.5, -v])]);

type Sheet = { [K in Exclude<keyof Pose, 'left' | 'right'>]: Curve } & { arm: { [K in keyof Arm]: Curve } };

// Of an arm the keys are the whole stride of the foot on its own side: as that lands, the arm is back.
const WALK: Sheet = {
  y: both([[0, -0.003], [0.16, -0.006], [0.4, 0.001], [0.66, 0.003], [0.86, 0]]),
  x: mirrored([[0, -0.006], [0.14, 0.018], [0.34, 0.04], [0.54, 0.045], [0.8, 0.028]]),
  turn: mirrored([[0, -0.17], [0.2, -0.14], [0.5, -0.015], [0.8, 0.135]]),
  roll: mirrored([[0, -0.055], [0.14, 0.055], [0.32, 0.175], [0.52, 0.2], [0.8, 0.125]]),
  tip: both([[0, 0.1], [0.3, 0.065], [0.7, 0.11]]),
  chestTurn: mirrored([[0, 0.04], [0.25, 0.034], [0.55, 0], [0.85, -0.034]]),
  chestRoll: mirrored([[0, 0.004], [0.2, -0.01], [0.5, -0.02], [0.8, -0.012]]),
  nod: both([[0, 0.03], [0.22, 0.042], [0.6, 0.008]]),
  // Held out from the body, as good as straight: they float beside her more than they swing, the hands last and turned out.
  arm: {
    fore: loop([[0.04, 0.2], [0.16, 0.15], [0.32, -0.04], [0.48, -0.25], [0.57, -0.29], [0.7, -0.2], [0.86, 0.06]]),
    away: loop([[0.04, 0.42], [0.3, 0.35], [0.56, 0.31], [0.8, 0.37]]),
    turned: loop([[0.04, -0.1], [0.56, -0.32]]),
    elbow: loop([[0.1, 0.16], [0.34, 0.2], [0.62, 0.44], [0.84, 0.27]]),
    wrist: loop([[0.08, -0.05], [0.3, 0.17], [0.56, 0.02], [0.8, -0.17]]),
    hand: loop([[0.12, 0.42], [0.38, 0.3], [0.64, 0.2], [0.88, 0.34]]),
  },
};

const JOG: Sheet = {
  // Lowest as a foot takes the weight, and a clear flight after it.
  y: both([[0, 0.004], [0.14, -0.026], [0.3, -0.04], [0.54, -0.012], [0.76, 0.028], [0.9, 0.026]]),
  x: mirrored([[0, 0.004], [0.14, 0.024], [0.32, 0.038], [0.6, 0.026], [0.85, 0.01]]),
  turn: mirrored([[0, -0.2], [0.14, -0.155], [0.4, 0], [0.66, 0.16], [0.86, 0.22]]),
  roll: mirrored([[0, 0.02], [0.14, 0.12], [0.32, 0.2], [0.6, 0.13], [0.84, 0.03]]),
  tip: both([[0, 0.05], [0.3, 0.02], [0.68, 0.1], [0.86, 0.08]]),
  chestTurn: mirrored([[0, 0.05], [0.4, 0.006], [0.8, -0.048]]),
  chestRoll: mirrored([[0, 0], [0.34, -0.016], [0.75, -0.006]]),
  nod: both([[0, 0.01], [0.34, 0.045], [0.8, -0.016]]),
  // It folds as it comes forward, the hand up beside the ribs; going back it opens out, away from the hip, and trails.
  arm: {
    fore: loop([[0, 0.56], [0.12, 0.48], [0.28, 0.2], [0.42, -0.1], [0.52, -0.2], [0.64, -0.1], [0.82, 0.32]]),
    away: loop([[0.02, 0.47], [0.24, 0.36], [0.5, 0.2], [0.76, 0.34]]),
    turned: loop([[0, -0.1], [0.26, -0.3], [0.52, -0.3], [0.78, -0.3]]),
    elbow: loop([[0.04, 0.5], [0.18, 0.72], [0.36, 1.5], [0.53, 1.84], [0.68, 1.58], [0.86, 0.86]]),
    wrist: loop([[0.04, -0.04], [0.28, 0.22], [0.54, -0.04], [0.78, -0.2]]),
    hand: loop([[0.06, 0.4], [0.3, 0.16], [0.54, 0], [0.8, 0.2]]),
  },
};

const SPRINT: Sheet = {
  y: both([[0, 0.002], [0.12, -0.03], [0.26, -0.042], [0.46, -0.008], [0.7, 0.034], [0.88, 0.024]]),
  x: mirrored([[0, 0.002], [0.24, 0.022], [0.5, 0.014], [0.8, 0.004]]),
  turn: mirrored([[0, -0.22], [0.12, -0.16], [0.32, 0.02], [0.56, 0.2], [0.82, 0.28]]),
  roll: mirrored([[0, 0], [0.12, 0.08], [0.26, 0.14], [0.5, 0.07], [0.8, 0.01]]),
  tip: both([[0, 0.03], [0.24, 0], [0.52, 0.1], [0.8, 0.07]]),
  chestTurn: mirrored([[0, 0.06], [0.3, 0.004], [0.7, -0.062]]),
  chestRoll: mirrored([[0, 0], [0.28, -0.008], [0.7, -0.002]]),
  nod: both([[0, 0.01], [0.3, 0.03], [0.75, -0.01]]),
  // Reaching: far ahead at the height of the shoulder, and long behind, the elbow never closed.
  arm: {
    fore: loop([[0.08, 0.42], [0.24, 0.04], [0.38, -0.56], [0.49, -0.84], [0.6, -0.7], [0.76, -0.06], [0.88, 0.34], [0.98, 0.5]]),
    away: loop([[0, 0.4], [0.24, 0.3], [0.5, 0.22], [0.76, 0.32]]),
    turned: loop([[0, -0.04], [0.5, -0.3]]),
    elbow: loop([[0.04, 0.5], [0.24, 0.78], [0.52, 1.24], [0.78, 0.84]]),
    wrist: loop([[0.02, 0], [0.26, 0.2], [0.5, -0.05], [0.76, -0.18]]),
    hand: loop([[0.04, 0.3], [0.52, 0.04]]),
  },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const PARTS = ['y', 'x', 'turn', 'roll', 'tip', 'chestTurn', 'chestRoll', 'nod'] as const;
const ARM = ['fore', 'away', 'turned', 'elbow', 'wrist', 'hand'] as const;
const arm = (): Arm => ({ fore: 0, away: 0, turned: 0, elbow: 0, wrist: 0, hand: 0 });
export const standing = (): Pose => ({ y: 0, x: 0, turn: 0, roll: 0, tip: 0, chestTurn: 0, chestRoll: 0, nod: 0, left: arm(), right: arm() });

/** The body at the left foot's `phase`, going this fast. `sway`: how much they make of it with their hips. */
export function poseAt(phase: number, speed: number, sway = 1, out: Pose = standing()): Pose {
  const [run, sprint] = [runningAt(speed), sprintingAt(speed)];
  const going = Math.min(1, Math.max(0, speed / 0.9));
  const at = (curves: [Curve, Curve, Curve], p: number) => mix(run < 1 ? curves[0](p) : 0, run > 0 ? mix(curves[1](p), sprint > 0 ? curves[2](p) : 0, sprint) : 0, run);
  for (const part of PARTS) out[part] = at([WALK[part], JOG[part], SPRINT[part]], phase) * going;
  for (const part of ['x', 'turn', 'roll'] as const) out[part] *= sway;
  // A leg is furthest forward before it lands, the more so the faster: the arm against it is back by then.
  const early = phase + mix(0.01, mix(0.06, 0.1, sprint), run);
  for (const [side, p] of [['left', early], ['right', early + 0.5]] as const)
    for (const part of ARM) out[side][part] = at([WALK.arm[part], JOG.arm[part], SPRINT.arm[part]], p) * (part === 'fore' || part === 'hand' ? going : 1);
  return out;
}
