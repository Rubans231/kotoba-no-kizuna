/**
 * How someone's speed over the ground changes. While they want to go
 * somewhere they do what is asked at once: up to speed in a step or two, and
 * round without losing any. Only when they want to stand does it take time,
 * longer from a sprint than from a walk. Pure.
 */

/** m/s. */
export const WALK = 1.1;
export const JOG = 3.6;
export const SPRINT = 7.6;

export interface Velocity {
  x: number;
  z: number;
}

/** m/s²: setting off, at once as good as; from one pace to another, through those between; and how they brake once no key is held, from slow and from fast. */
const PICK_UP = 22;
const CHANGE = 8;
/** Slower than this they set off, m/s. */
const SET_OFF = 0.9;
const EASE_OFF = 3.6;
const BRAKE = 7;
/** rad/s: the way they go turns to the way they want this fast, whatever their speed: right round in a seventh of a second. */
const STEER = 22;
/** 1/s: how quickly the body comes round to the way they go. */
export const FACING = 15;
/** Slower than this they have stopped, or turn on the spot, m/s. */
const STOPPED = 0.06;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** The velocity a moment later, when they want to go `wanted` (0, 0: to stand). Momentum is only for letting go: as long as they want to go somewhere, they go there. */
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
  // How fast, and which way, each by itself: turning costs no speed.
  const rate = speed < SET_OFF ? PICK_UP : CHANGE;
  const next = speed + Math.min(rate * dt, Math.max(-rate * dt, target - speed));
  const way = Math.atan2(wanted.x, wanted.z);
  const going = speed < STOPPED ? way : Math.atan2(now.x, now.z);
  const off = wrap(way - going);
  const turned = going + Math.sign(off) * Math.min(Math.abs(off), STEER * dt);
  return { x: Math.sin(turned) * next, z: Math.cos(turned) * next };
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
