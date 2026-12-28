/**
 * Where the camera is, behind and over the one you play. Far away it looks
 * past their shoulder; close by they are in the middle of the picture. With a
 * wall behind them it goes up and looks down, so long as that gives it more
 * room, instead of into their head; and it never jumps: in at once, when
 * something comes between, and out again slowly. Pure, but for what it keeps
 * from frame to frame.
 */

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** So near the camera should not come to them, m, and nearer than this it isn't shown at all what it would look into. */
const ROOM = 1.35;
const FADES = 1.0;
const GONE = 0.62;
/** Looked for so much further up, radians. */
const LIFTS = [0, 0.18, 0.36, 0.54, 0.72, 0.9, 1.08, 1.22, 1.34, 1.44, 1.54, 1.7, 2.1];
/** Nearly from straight above: with their back flat against a wall. */
const STEEPEST = 1.5;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far beside them it looks past, m: not at all close by. */
export const shoulder = (distance: number) => 0.45 * smooth(2.6, 5.4, distance);
/** How high on them it looks: at the face close by. */
export const lookAt = (distance: number) => 1.5 + 0.08 * (1 - smooth(1.4, 3.2, distance));
/** How much of them is drawn, with the camera this far from their head: 0 to 1. */
export const shownAt = (distance: number) => smooth(GONE, FADES, distance);

export class View {
  readonly eye: Point = { x: 0, y: 0, z: 0 };
  readonly aim: Point = { x: 0, y: 0, z: 0 };
  /** How far the camera is from what it looks at. */
  away = 0;
  private lift = 0;
  private room = Infinity;

  /** `clear(from, to)`: how far along the way is free, 0 to 1. `floor`: the eye stays over it. */
  place(target: Point, yaw: number, pitch: number, distance: number, floor: number, dt: number, clear: (from: Point, to: Point) => number): void {
    const past = shoulder(distance);
    const spot = (out: Point, steep: number): number => {
      const flat = Math.cos(steep) * distance;
      // Looking down there is no shoulder to look past: the picture would lean.
      const aside = past * Math.cos(steep);
      out.x = target.x + Math.sin(yaw) * flat + Math.cos(yaw) * aside;
      out.y = Math.max(floor, target.y + Math.sin(steep) * distance);
      out.z = target.z + Math.cos(yaw) * flat - Math.sin(yaw) * aside;
      return Math.hypot(out.x - target.x, out.y - target.y, out.z - target.z);
    };
    const steeper = (lift: number) => Math.max(pitch, Math.min(STEEPEST, pitch + lift));
    // As little further up as gives it room; if nothing does, where there is most.
    let [wanted, most] = [0, -1];
    for (const lift of LIFTS) {
      const long = spot(this.eye, steeper(lift));
      const free = clear(target, this.eye) * long;
      if (free > most + 0.05) [wanted, most] = [lift, free];
      if (free >= Math.min(ROOM, long * 0.98)) break;
    }
    this.lift += (wanted - this.lift) * (1 - Math.exp(-(wanted > this.lift ? 9 : 3) * dt));
    const long = spot(this.eye, steeper(this.lift));
    const free = clear(target, this.eye) * long;
    this.room = free < this.room ? free : this.room + (free - this.room) * (1 - Math.exp(-4 * dt));
    this.away = Math.min(long, this.room);
    const k = long > 1e-6 ? this.away / long : 0;
    for (const axis of ['x', 'y', 'z'] as const) {
      // Past them, along the way it would look with nothing between.
      const over = target[axis];
      this.eye[axis] = over + (this.eye[axis] - over) * k;
    }
    const steep = steeper(this.lift);
    this.aim.x = target.x - Math.sin(yaw) * Math.cos(steep) * 6;
    this.aim.y = target.y - Math.sin(steep) * 6;
    this.aim.z = target.z - Math.cos(yaw) * Math.cos(steep) * 6;
  }

  /** Somewhere else altogether: nothing of before counts. */
  reset(): void {
    this.lift = 0;
    this.room = Infinity;
  }
}
