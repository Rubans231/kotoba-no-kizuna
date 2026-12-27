/**
 * Where the hero's feet go: planted while they carry, swung through while they
 * don't. A planted foot goes back exactly as fast as the body goes forward, so
 * it never slides, at any speed. Pure. Metres and radians, in the body's own
 * space: z is forward, y up from the ground; the ankle at rest is at y 0.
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

const STRIDES: [speed: number, cadence: number, duty: number, lift: number][] = [
  [0, 0.85, 0.66, 0.05],
  [1.4, 1.0, 0.61, 0.1],
  [2.6, 1.38, 0.47, 0.17],
  [4, 1.72, 0.37, 0.27],
  [9.5, 2.4, 0.225, 0.43],
  [14, 3.3, 0.2, 0.46],
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The stride at a speed over the ground, m/s. */
export function strideAt(speed: number): Stride {
  const k = Math.max(1, STRIDES.findIndex(([v], i) => i > 0 && speed <= v));
  const [a, b] = speed > STRIDES[STRIDES.length - 1][0] ? STRIDES.slice(-2) : [STRIDES[k - 1], STRIDES[k]];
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
  // The faster, the nearer under the body it lands.
  const running = smooth(1.8, 4, speed);
  const front = length * mix(0.52, 0.42, running);
  const pushOff = mix(0.55, 0.85, running) * smooth(0, 1.2, speed);
  if (p < duty) {
    const s = p / duty;
    const heelUp = smooth(mix(0.62, 0.42, running), 1, s);
    const landing = (1 - smooth(0, 0.22, s)) * smooth(0, 1.2, speed);
    // As the heel comes up the ankle turns about the toes.
    return { z: front - length * s, y: heelUp * Math.sin(pushOff) * 0.13 + landing * 0.012, pitch: heelUp * pushOff - landing * mix(0.32, 0.06, running), toe: heelUp * pushOff * 0.85, planted: true };
  }
  const s = (p - duty) / (1 - duty);
  // It leaves and lands at the ground's own speed: a cubic between the two.
  const slope = Math.max(-2.2 * length, (-length / duty) * (1 - duty));
  const h00 = 2 * s ** 3 - 3 * s ** 2 + 1;
  const z = h00 * (front - length) + (1 - h00) * front + (s ** 3 - 2 * s ** 2 + s) * slope + (s ** 3 - s ** 2) * slope;
  const leaving = 1 - smooth(0, 0.3, s);
  const high = Math.sin(Math.PI * s ** mix(0.95, 0.75, running)) * lift;
  const trailing = Math.sin(Math.PI * Math.min(1, s * 1.25)) * mix(0.25, 0.95, running);
  const reaching = smooth(0.62, 1, s) * mix(0.32, 0.06, running) * smooth(0, 1.2, speed);
  return { z, y: high + leaving * Math.sin(pushOff) * 0.13 + smooth(0.8, 1, s) * 0.012 * smooth(0, 1.2, speed), pitch: leaving * pushOff + trailing * (1 - leaving) - reaching, toe: leaving * pushOff * 0.85, planted: false };
}

/** How the hips rise and fall: highest over the foot in a walk, lowest in a run. From `phase` of the left foot. */
export function bobAt(phase: number, speed: number, { duty }: Stride): number {
  const running = smooth(1.8, 3.2, speed);
  return Math.cos(4 * Math.PI * (phase - duty / 2)) * mix(0.014, -0.034, running) * smooth(0, 1, speed);
}
