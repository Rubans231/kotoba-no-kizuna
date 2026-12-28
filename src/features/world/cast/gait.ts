/**
 * How someone walks and runs, from a phase and a speed: where the feet go
 * (what the body does over them: poses.ts). A planted foot goes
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
  /** Out to its own side, to pass the leg that stands, m. */
  aside: number;
  planted: boolean;
}

/** Between strolling and running: 0 to 1. */
export const runningAt = (speed: number) => smooth(1.9, 2.9, speed);
/** Between jogging and sprinting. */
export const sprintingAt = (speed: number) => smooth(4.2, 7, speed);

const STRIDES: [speed: number, cadence: number, duty: number, lift: number][] = [
  [0, 0.72, 0.68, 0.03],
  [0.7, 0.8, 0.64, 0.045],
  [1.1, 0.91, 0.6, 0.06],
  [2.3, 1.3, 0.47, 0.15],
  [3.6, 1.5, 0.34, 0.28],
  [5, 1.54, 0.27, 0.38],
  [7.6, 1.62, 0.19, 0.5],
  [11, 2.3, 0.18, 0.5],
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
  // It lands not far before the body, so that the hips don't sink to reach it, and pushes off far behind, up on its toes.
  const front = length * mix(0.41, 0.36, running);
  const pushOff = mix(0.74, 0.92, running) * going;
  // A heel first when walking; running, the middle of the foot.
  const heel = mix(0.2, 0.08, running) * going;
  if (p < duty) {
    const s = p / duty;
    const up = smooth(mix(0.46, 0.42, running), 1, s) ** 1.25;
    const landing = 1 - smooth(0, mix(0.26, 0.16, running), s);
    // As the heel comes up the ankle turns about the toes.
    return { z: front - length * s, y: Math.sin(up * pushOff) * 0.135 + landing * heel * 0.05, pitch: up * pushOff - landing * heel, toe: up * pushOff * 0.8, aside: 0, planted: true };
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
  return { z, y: high + leaving * Math.sin(pushOff) * 0.135 + smooth(0.75, 1, s) * heel * 0.05, pitch: leaving * pushOff + trailing * (1 - leaving) - ready, toe: leaving * pushOff * 0.8, aside: Math.sin(Math.PI * s) ** 2 * mix(0.034, 0.02, running) * going, planted: false };
}
