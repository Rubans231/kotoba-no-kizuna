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
 *   the leg that carries pushed out and up, the elbows bent by the waist.
 * - Jogging, the elbows stay in and bent; the forearms go to and fro.
 * - Sprinting, they lean into it, with the same calm beat and far longer strides.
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
/** From the ribs up nothing sways: the hips do it all under them. */
const still: Curve = () => 0;

const WALK: Sheet = {
  y: both([[0, -0.003], [0.16, -0.006], [0.4, 0.001], [0.66, 0.003], [0.86, 0]]),
  x: mirrored([[0, -0.006], [0.14, 0.018], [0.34, 0.04], [0.54, 0.045], [0.8, 0.028]]),
  turn: mirrored([[0, -0.17], [0.2, -0.14], [0.5, -0.015], [0.8, 0.135]]),
  roll: mirrored([[0, -0.055], [0.14, 0.055], [0.32, 0.175], [0.52, 0.2], [0.8, 0.125]]),
  tip: both([[0, 0.1], [0.3, 0.065], [0.7, 0.11]]),
  chestTurn: still,
  chestRoll: still,
  nod: both([[0, 0.03], [0.22, 0.042], [0.6, 0.008]]),
  // The elbows by the waist and bent, the forearms before her with the hands turned out a little: they hardly swing.
  arm: {
    fore: loop([[0.04, 0.3], [0.16, 0.26], [0.32, 0.1], [0.48, -0.04], [0.57, -0.07], [0.7, 0], [0.86, 0.18]]),
    away: loop([[0.04, 0.2], [0.3, 0.18], [0.56, 0.17], [0.8, 0.18]]),
    turned: loop([[0.04, -0.1], [0.56, -0.3]]),
    elbow: loop([[0.1, 0.62], [0.34, 0.72], [0.62, 0.98], [0.84, 0.8]]),
    wrist: loop([[0.08, -0.05], [0.3, 0.15], [0.56, 0.02], [0.8, -0.15]]),
    hand: loop([[0.12, 0.34], [0.38, 0.28], [0.64, 0.22], [0.88, 0.3]]),
  },
};

const JOG: Sheet = {
  // Lowest as a foot takes the weight, and a clear flight after it.
  y: both([[0, 0.004], [0.14, -0.026], [0.3, -0.04], [0.54, -0.012], [0.76, 0.028], [0.9, 0.026]]),
  x: mirrored([[0, 0.004], [0.14, 0.024], [0.32, 0.038], [0.6, 0.026], [0.85, 0.01]]),
  turn: mirrored([[0, -0.2], [0.14, -0.155], [0.4, 0], [0.66, 0.16], [0.86, 0.22]]),
  roll: mirrored([[0, 0.02], [0.14, 0.12], [0.32, 0.2], [0.6, 0.13], [0.84, 0.03]]),
  tip: both([[0, 0.05], [0.3, 0.02], [0.68, 0.1], [0.86, 0.08]]),
  chestTurn: still,
  chestRoll: still,
  nod: both([[0, 0.01], [0.34, 0.045], [0.8, -0.016]]),
  // The elbows in at the waist and bent all the way: it is the forearms that go to and fro, the hands up beside the ribs and loose.
  arm: {
    fore: loop([[0, 0.62], [0.12, 0.55], [0.28, 0.34], [0.42, 0.14], [0.52, 0.06], [0.64, 0.13], [0.82, 0.44]]),
    away: loop([[0.02, 0.26], [0.24, 0.23], [0.5, 0.2], [0.76, 0.22]]),
    turned: loop([[0, -0.2], [0.26, -0.34], [0.52, -0.42], [0.78, -0.34]]),
    elbow: loop([[0.05, 1.34], [0.22, 1.42], [0.53, 1.74], [0.8, 1.5]]),
    wrist: loop([[0.04, -0.02], [0.28, 0.16], [0.54, -0.03], [0.78, -0.14]]),
    hand: loop([[0.06, 0.3], [0.3, 0.2], [0.54, 0.1], [0.8, 0.2]]),
  },
};

const SPRINT: Sheet = {
  y: both([[0, 0.002], [0.12, -0.03], [0.26, -0.042], [0.46, -0.008], [0.7, 0.034], [0.88, 0.024]]),
  x: mirrored([[0, 0.002], [0.24, 0.022], [0.5, 0.014], [0.8, 0.004]]),
  turn: mirrored([[0, -0.22], [0.12, -0.16], [0.32, 0.02], [0.56, 0.2], [0.82, 0.28]]),
  roll: mirrored([[0, 0], [0.12, 0.08], [0.26, 0.14], [0.5, 0.07], [0.8, 0.01]]),
  tip: both([[0, 0.03], [0.24, 0], [0.52, 0.1], [0.8, 0.07]]),
  chestTurn: still,
  chestRoll: still,
  nod: both([[0, 0.01], [0.3, 0.03], [0.75, -0.01]]),
  // They go along with the legs, close to the body, the elbow bent and never stretched.
  arm: {
    fore: loop([[0.08, 0.66], [0.24, 0.24], [0.38, -0.26], [0.49, -0.48], [0.6, -0.38], [0.76, 0.1], [0.88, 0.54], [0.98, 0.74]]),
    away: loop([[0, 0.28], [0.24, 0.23], [0.5, 0.19], [0.76, 0.23]]),
    turned: loop([[0, -0.14], [0.5, -0.34]]),
    elbow: loop([[0.04, 1.12], [0.24, 1.16], [0.52, 1.5], [0.78, 1.26]]),
    wrist: loop([[0.02, 0], [0.26, 0.16], [0.5, -0.04], [0.76, -0.14]]),
    hand: loop([[0.04, 0.22], [0.52, 0.04]]),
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
