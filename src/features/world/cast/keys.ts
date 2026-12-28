/**
 * Keyframes, and what is loose. A `Curve` goes through its keys as an
 * animator's does: smoothly, and flat where it turns, so that it never swings
 * past a key by itself. A `Loose` goes after a value as a limb does: late, a
 * little too far, and back. Pure.
 */

export type Key = [at: number, value: number];
export type Curve = (at: number) => number;

/** The slope at a key: none where the curve turns, and never so steep that it would pass the next. */
function slope(before: Key, key: Key, after: Key): number {
  const [a, b] = [(key[1] - before[1]) / (key[0] - before[0]), (after[1] - key[1]) / (after[0] - key[0])];
  if (a * b <= 0) return 0;
  const even = (after[1] - before[1]) / (after[0] - before[0]);
  return Math.sign(even) * Math.min(Math.abs(even), 3 * Math.abs(a), 3 * Math.abs(b));
}

function between(a: Key, b: Key, from: number, to: number, at: number): number {
  const long = b[0] - a[0];
  const s = (at - a[0]) / long;
  const [s2, s3] = [s * s, s * s * s];
  return (2 * s3 - 3 * s2 + 1) * a[1] + (s3 - 2 * s2 + s) * long * from + (3 * s2 - 2 * s3) * b[1] + (s3 - s2) * long * to;
}

/** Round and round, once in 0 to 1. Keys in order, the first at or after 0, the last before 1. */
export function loop(keys: Key[]): Curve {
  const n = keys.length;
  const key = (k: number): Key => {
    const round = Math.floor(k / n);
    const [at, value] = keys[k - round * n];
    return [at + round, value];
  };
  const slopes = keys.map((_, k) => slope(key(k - 1), key(k), key(k + 1)));
  return (at) => {
    const p = at - Math.floor(at);
    let k = n - 1;
    while (k >= 0 && keys[k][0] > p) k--;
    return between(key(k), key(k + 1), slopes[(k + n) % n], slopes[(k + 1) % n], p);
  };
}

/** Once, from its first key to its last; before and after it stays there. */
export function track(keys: Key[]): Curve {
  const last = keys.length - 1;
  const slopes = keys.map((key, k) => (k === 0 || k === last ? 0 : slope(keys[k - 1], key, keys[k + 1])));
  return (at) => {
    if (at <= keys[0][0]) return keys[0][1];
    if (at >= keys[last][0]) return keys[last][1];
    let k = last - 1;
    while (keys[k][0] > at) k--;
    return between(keys[k], keys[k + 1], slopes[k], slopes[k + 1], at);
  };
}

/** Goes after what it should be, on a damped spring. The same at any frame rate. */
export class Loose {
  value: number;
  speed = 0;
  private readonly beats: number;
  private readonly damped: number;

  /** `hertz`: how quickly it follows; `damping`: 1 goes straight there, less goes past it first. */
  constructor(hertz: number, damping: number, value = 0) {
    this.beats = hertz * 2 * Math.PI;
    this.damped = Math.min(0.999, damping);
    this.value = value;
  }

  to(wanted: number, dt: number): number {
    // As it is solved on paper, not in steps: a long frame can't make it jump.
    const decay = this.damped * this.beats;
    const rings = this.beats * Math.sqrt(1 - this.damped ** 2);
    const off = this.value - wanted;
    const b = (this.speed + decay * off) / rings;
    const [c, s, e] = [Math.cos(rings * dt), Math.sin(rings * dt), Math.exp(-decay * dt)];
    this.value = wanted + e * (off * c + b * s);
    this.speed = e * ((b * rings - off * decay) * c - (off * rings + b * decay) * s);
    return this.value;
  }

  /** Knocked: it swings and comes back. */
  push(speed: number): void {
    this.speed += speed;
  }
}
