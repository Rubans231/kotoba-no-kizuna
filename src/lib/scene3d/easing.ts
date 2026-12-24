/** Easing and timing for the 3D scenes. Pure, so the shapes of the motion can be tested. */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const easeInQuad = (t: number) => t * t;
export const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
export const easeInExpo = (t: number) => (t <= 0 ? 0 : 2 ** (10 * t - 10));

/** Overshoots, then settles: for things that pop in. */
export function easeOutBack(t: number, s = 1.70158): number {
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/** A springy settle: starts at 0, ends at 1, wobbling on the way. */
export function easeOutElastic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
}

/** Where `t` is inside [from, to], 0..1 (0 before, 1 after). */
export const phase = (t: number, from: number, to: number) => clamp01((t - from) / (to - from));

/** A hop: 0 at both ends, 1 at the middle. */
export const arc = (t: number) => 4 * t * (1 - t);

/**
 * Exponential smoothing that doesn't depend on the frame rate: the fraction
 * of the way to move this frame, so that half the distance is covered every
 * `halfLife` seconds.
 */
export const damp = (halfLife: number, dt: number) => 1 - 2 ** (-dt / Math.max(1e-4, halfLife));

/** A small, deterministic random source, for scenes that should look the same each time. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };
}

/**
 * How a camera shakes: a sum of sines, faded out, so it never jitters like
 * noise and always ends at rest. `t` and `length` in seconds.
 */
export function shake(t: number, length: number, strength: number): { x: number; y: number } {
  if (t < 0 || t > length) return { x: 0, y: 0 };
  const fade = (1 - t / length) ** 2 * strength;
  return {
    x: (Math.sin(t * 47) * 0.6 + Math.sin(t * 83 + 1.3) * 0.4) * fade,
    y: (Math.sin(t * 59 + 0.7) * 0.6 + Math.sin(t * 97 + 2.1) * 0.4) * fade,
  };
}
