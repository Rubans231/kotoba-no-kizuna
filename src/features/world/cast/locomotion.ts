/**
 * How someone's speed over the ground changes, when they want to go or stop:
 * they take time to pick up speed, longer to lose it from a sprint than from a
 * walk, and turn back by slowing first. Pure.
 */

/** m/s. */
export const WALK = 1.6;
export const JOG = 3.6;
export const SPRINT = 7.6;

export interface Velocity {
  x: number;
  z: number;
}

/** m/s²: setting off, and how hard they brake from slow and from fast. */
const PICK_UP = 7.5;
const EASE_OFF = 3.6;
const BRAKE = 7;
/** Turning aside or back, feet digging in. */
const TURN = 17;
/** Slower than this they have stopped, m/s. */
const STOPPED = 0.06;

/** The velocity a moment later, when they want to go `wanted` (0, 0: to stand). */
export function move(now: Velocity, wanted: Velocity, dt: number): Velocity {
  const speed = Math.hypot(now.x, now.z);
  const target = Math.hypot(wanted.x, wanted.z);
  if (target < 1e-6) {
    // Through the slower gaits to a stand: the last steps are gentle.
    const rate = EASE_OFF + (BRAKE - EASE_OFF) * Math.min(1, speed / SPRINT);
    const left = speed - rate * dt;
    if (left < STOPPED) return { x: 0, z: 0 };
    return { x: (now.x / speed) * left, z: (now.z / speed) * left };
  }
  const [dx, dz] = [wanted.x - now.x, wanted.z - now.z];
  const far = Math.hypot(dx, dz);
  if (far < 1e-6) return { ...wanted };
  // Along the way they go, picking up or easing off; across it, turning.
  const along = speed > 0.4 ? Math.abs((dx * now.x + dz * now.z) / (far * speed)) : 1;
  const straight = target >= speed ? PICK_UP : EASE_OFF + 1.5;
  const back = speed > 0.4 && now.x * wanted.x + now.z * wanted.z < 0;
  const rate = back ? TURN * 0.8 : straight * along + TURN * (1 - along);
  const step = Math.min(1, (rate * dt) / far);
  return { x: now.x + dx * step, z: now.z + dz * step };
}

/** How long and how far it takes to stop from a speed. */
export function stopping(speed: number, dt = 1 / 120): { seconds: number; metres: number } {
  let v: Velocity = { x: speed, z: 0 };
  let seconds = 0;
  let metres = 0;
  while (v.x > 0 && seconds < 10) {
    v = move(v, { x: 0, z: 0 }, dt);
    metres += v.x * dt;
    seconds += dt;
  }
  return { seconds, metres };
}
