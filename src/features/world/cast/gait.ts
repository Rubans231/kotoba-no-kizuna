/**
 * How someone walks and runs, from a phase and a speed: where the feet go,
 * what the hips do over them, and the arms against them. A planted foot goes
 * back exactly as fast as the body goes forward, so it never slides, at any
 * speed; slowing down is going through all the slower strides. Pure. Metres
 * and radians, in the body's own space: z is forward, y up from the ground;
 * the ankle at rest is at y 0.
 */

export interface Stride {
  /** Whole strides (both feet) a second. */
  cadence: number;
  /** The share of a stride a foot is on the ground: over a half it's a walk, under it a run. */
  duty: number;
  /** How high the ankle comes as it swings through. */
  lift: number;
}

export interface Foot {
  y: number;
  z: number;
  /** Toes down (+) or up (-). */
  pitch: number;
  /** The toes bent back, as the heel leaves the ground. */
  toe: number;
  planted: boolean;
}

export interface Body {
  /** The hips up and down, and over the foot that carries (to the left, +). */
  y: number;
  x: number;
  /** The left side of the hips forward; that side lower. */
  turn: number;
  drop: number;
  /** The left arm: 1 all the way back, -1 all the way forward. The right is its opposite. */
  leftArm: number;
}

/** Between strolling and running: 0 to 1. */
export const runningAt = (speed: number) => smooth(1.9, 2.9, speed);
/** Between jogging and sprinting. */
export const sprintingAt = (speed: number) => smooth(4.2, 7, speed);

const STRIDES: [speed: number, cadence: number, duty: number, lift: number][] = [
  [0, 0.78, 0.68, 0.04],
  [0.8, 0.84, 0.65, 0.06],
  [1.5, 1.0, 0.6, 0.085],
  [2.3, 1.24, 0.47, 0.15],
  [3.4, 1.42, 0.35, 0.25],
  [5, 1.6, 0.275, 0.34],
  [7.6, 1.92, 0.225, 0.43],
  [11, 2.5, 0.2, 0.46],
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
/** Up from 0 and down to 0 again, its top at `top`. */
const hump = (s: number, top: number) => (s < top ? smooth(0, top, s) : 1 - smooth(top, 1, s));

/** The stride at a speed over the ground, m/s. */
export function strideAt(speed: number): Stride {
  const last = STRIDES.length - 1;
  const k = Math.max(1, speed > STRIDES[last][0] ? last : STRIDES.findIndex(([v], i) => i > 0 && speed <= v));
  const [a, b] = [STRIDES[k - 1], STRIDES[k]];
  const t = Math.min(1, Math.max(0, (speed - a[0]) / (b[0] - a[0])));
  return { cadence: mix(a[1], b[1], t), duty: mix(a[2], b[2], t), lift: mix(a[3], b[3], t) };
}

/** How far a planted foot goes back under the body. */
export const reach = (speed: number, { cadence, duty }: Stride) => (speed * duty) / cadence;

/** A foot at `phase` of its stride (0 to 1): it lands at 0. */
export function footAt(phase: number, speed: number, stride: Stride): Foot {
  const p = phase - Math.floor(phase);
  const { duty, lift } = stride;
  const length = reach(speed, stride);
  const running = runningAt(speed);
  const going = smooth(0, 0.9, speed);
  // Running, it lands nearly under the body, and pushes off far behind it.
  const front = length * mix(0.5, 0.36, running);
  const pushOff = mix(0.62, 0.92, running) * going;
  // A heel first when walking; running, the middle of the foot.
  const heel = mix(0.3, 0.08, running) * going;
  if (p < duty) {
    const s = p / duty;
    const up = smooth(mix(0.55, 0.42, running), 1, s) ** 1.25;
    const landing = 1 - smooth(0, mix(0.26, 0.16, running), s);
    // As the heel comes up the ankle turns about the toes.
    return { z: front - length * s, y: Math.sin(up * pushOff) * 0.135 + landing * heel * 0.05, pitch: up * pushOff - landing * heel, toe: up * pushOff * 0.8, planted: true };
  }
  const s = (p - duty) / (1 - duty);
  // It leaves and lands at the ground's own speed: a cubic between the two.
  const slope = Math.max(-2.4 * length, (-length / duty) * (1 - duty));
  const h = s * s * (3 - 2 * s);
  const z = (1 - h) * (front - length) + h * front + (s ** 3 - 2 * s ** 2 + s) * slope + (s ** 3 - s ** 2) * slope;
  const leaving = 1 - smooth(0, mix(0.34, 0.22, running), s);
  // The heel kicks up behind first, then the knee brings it through lower.
  const high = hump(s, mix(0.4, 0.36, running)) * lift;
  const trailing = hump(Math.min(1, s / 0.86), 0.34) * mix(0.3, 1.15, running);
  const ready = smooth(0.6, 1, s) * heel;
  return { z, y: high + leaving * Math.sin(pushOff) * 0.135 + smooth(0.75, 1, s) * heel * 0.05, pitch: leaving * pushOff + trailing * (1 - leaving) - ready, toe: leaving * pushOff * 0.8, planted: false };
}

/**
 * What the rest does over the feet, at the left foot's `phase`. Walking, the
 * hips vault over the foot that carries; running, they sink onto it and fly
 * between. The left arm goes forward with the right leg.
 */
export function bodyAt(phase: number, speed: number, { duty }: Stride): Body {
  const running = runningAt(speed);
  const going = smooth(0, 0.9, speed);
  const round = (at: number) => Math.cos(2 * Math.PI * (phase - at));
  const over = duty / 2;
  // The leg is furthest forward a little before it lands when running: the knee leads.
  const leads = mix(0.985, 0.92, running);
  return {
    y: Math.cos(4 * Math.PI * (phase - over)) * mix(0.015, -0.03, running) * going,
    x: round(over) * mix(0.02, 0.01, running) * going,
    turn: round(leads) * mix(0.09, 0.17, running) * going,
    // The side whose leg swings through hangs a little.
    drop: -round(over) * mix(0.055, 0.05, running) * going,
    leftArm: round(leads + 0.015) * going,
  };
}
