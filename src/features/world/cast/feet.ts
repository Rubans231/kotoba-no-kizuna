import * as THREE from 'three';
import { footAt, reach, strideAt } from './gait';
import type { Stride } from './gait';
import type { FootRest } from './idle';

/**
 * The two feet on the ground: carried along by the stride while someone goes,
 * and where they were put while they stand, until they take a step to stand
 * better. A foot that stands stays where it is, whatever the body does over it.
 * The last steps before a stop go to where the body will come to rest.
 */

export interface Placed {
  /** The ankle, in the body's own space: to the left, up from where it is at rest, ahead. */
  at: THREE.Vector3;
  /** Turned out to the left (+). */
  turn: number;
  pitch: number;
  toe: number;
  planted: boolean;
}

interface Standing extends Placed {
  /** On the ground, in the world. */
  x: number;
  z: number;
  facing: number;
  /** How far from its stride it was as it left the ground. */
  off: THREE.Vector2;
  offTurn: number;
  /** The share of its stride it was down for, when it left the ground. */
  duty: number;
  step: { t: number; seconds: number; x: number; z: number; facing: number; y: number; pitch: number; toe: number } | null;
}

/** Slower than this they stand, faster than the other they go, m/s. */
const STANDS = 0.4;
const GOES = 0.55;
/** Braking to a stand, from this speed on the steps are the last ones, m/s and m/s². */
const LAST_STEPS = 1.5;
const BRAKING = 2.2;
/** As far behind as a foot stays down, m, and the most strides a second to see to it. */
const BEHIND = 0.6;
const QUICKEST = 3.2;
/** A foot on the ground turned further than this from the way they go, or this far off it, can't carry them, radians and m. */
const TWISTED = 0.65;
const ASTRAY = 0.28;
/** A foot this far from where it would rest takes a step there, m and radians. */
const OFF = 0.055;
const TURNED = 0.4;

export class Feet {
  readonly left = placed();
  readonly right = placed();
  /** Of the left foot's stride. */
  phase = 0;
  going = false;
  private fresh = true;

  /** `asideWalking`: how near the middle line the feet land. `body`: the root, where the scene put it. `change`: of the speed, m/s². */
  update(dt: number, speed: number, body: { x: number; z: number; facing: number }, rests: { left: FootRest; right: FootRest }, asideWalking: number, ahead: number, change = 0): void {
    const was = this.going;
    const ending = change < -BRAKING && speed < LAST_STEPS;
    this.going = !ending && speed > (was ? STANDS : GOES);
    // How far the body still goes before it stands.
    const rest = ending ? Math.min(0.4, (speed * speed) / (-2 * change)) : 0;
    const goes = { x: body.x + Math.sin(body.facing) * rest, z: body.z + Math.cos(body.facing) * rest, facing: body.facing };
    const stride = strideAt(speed);
    const [sin, cos] = [Math.sin(body.facing), Math.cos(body.facing)];
    if (this.going) {
      if (!was) {
        // The one in the air goes on, or the one behind goes first.
        const left = this.left.planted === this.right.planted ? this.left.at.z <= this.right.at.z : !this.left.planted;
        this.phase = stride.duty + (left ? 0 : 0.5);
      }
      this.phase = (this.phase + dt * this.cadence(speed, stride, body, sin, cos)) % 1;
    }
    for (const [foot, s, offset, stance] of [[this.left, 1, 0, rests.left], [this.right, -1, 0.5, rests.right]] as const) {
      if (this.fresh) {
        this.put(foot, body, sin, cos, stance.aside * s, stance.ahead, stance.out * s);
      }
      if (this.going) {
        const p = this.phase + offset - Math.floor(this.phase + offset);
        // Slowing, feet stay down for longer: not one that is in the air already, that finishes its step.
        const duty = foot.planted || p < foot.duty ? stride.duty : Math.min(foot.duty, stride.duty);
        const step = footAt(p, speed, { ...stride, duty });
        const [x, z, out] = [(asideWalking + step.aside) * s, step.z + ahead, 0.05 * s];
        const [hereX, hereZ] = this.local(foot, body, sin, cos);
        if (step.planted) {
          // It lands where its stride says, and stays there until it leaves, whatever the body does meanwhile.
          if (!foot.planted) this.put(foot, body, sin, cos, foot.at.x, foot.at.z, foot.turn);
          const [lx, lz] = this.local(foot, body, sin, cos);
          const heel = heelUp(lz);
          foot.at.set(lx, Math.max(step.y, Math.sin(heel) * HEEL), lz);
          foot.turn = wrap(foot.facing - body.facing);
          foot.pitch = heel > 0 ? Math.max(step.pitch, heel) : step.pitch;
          foot.toe = Math.max(step.toe, heel * 0.8);
        } else {
          if (foot.planted) {
            // From there, not from where it would have been: made good on the way through.
            foot.off.set(hereX - x, hereZ - z);
            foot.offTurn = wrap(foot.facing - body.facing) - out;
            foot.duty = duty;
          }
          const through = Math.min(1, (p - duty) / (1 - duty) / 0.85);
          const left = 1 - through * through * (3 - 2 * through);
          foot.at.set(x + foot.off.x * left, step.y, z + foot.off.y * left);
          foot.turn = out + foot.offTurn * left;
          foot.pitch = step.pitch;
          foot.toe = step.toe;
        }
        foot.planted = step.planted;
        foot.step = null;
        continue;
      }
      if (was && !foot.planted) {
        // In the air as the stride ends: from there to where it will stand.
        this.put(foot, body, sin, cos, foot.at.x, foot.at.z, foot.turn);
        const far = Math.hypot(goes.x - body.x, goes.z - body.z) + stance.ahead - foot.at.z;
        foot.step = { t: 0, seconds: Math.min(0.28, 0.1 + Math.abs(far) * 0.28), x: foot.x, z: foot.z, facing: foot.facing, y: foot.at.y, pitch: foot.pitch, toe: foot.toe };
      }
      const other = foot === this.left ? this.right : this.left;
      this.stand(foot, other, dt, body, goes, sin, cos, stance.aside * s, stance.ahead, stance.out * s);
    }
    this.fresh = false;
  }

  /** Put down somewhere else altogether (a door, a map): standing there. */
  reset(): void {
    this.fresh = true;
    this.going = false;
  }

  /** Slowing down, the foot behind was put down for a longer stride than this: quicker then, so that it leaves before the leg is too short. */
  private cadence(speed: number, stride: Stride, body: { x: number; z: number; facing: number }, sin: number, cos: number): number {
    const furthest = Math.max(0.4, Math.min(BEHIND, reach(speed, stride) * 0.6));
    let cadence = stride.cadence;
    for (const [foot, offset] of [[this.left, 0], [this.right, 0.5]] as const) {
      const p = (this.phase + offset) % 1;
      if (!foot.planted || p >= stride.duty) continue;
      const [aside, ahead] = this.local(foot, body, sin, cos);
      // Turning round, one that points another way, or is out to the side, is picked up at once.
      if (Math.abs(wrap(foot.facing - body.facing)) > TWISTED || Math.hypot(aside, Math.max(0, ahead - 0.3)) > ASTRAY) cadence = QUICKEST;
      const left = furthest + ahead;
      cadence = Math.max(cadence, Math.min(QUICKEST, ((stride.duty - p) * speed) / Math.max(0.02, left)));
    }
    return cadence;
  }

  private stand(foot: Standing, other: Standing, dt: number, body: { x: number; z: number; facing: number }, goes: { x: number; z: number }, sin: number, cos: number, x: number, z: number, turn: number): void {
    const wantX = goes.x + x * cos + z * sin;
    const wantZ = goes.z - x * sin + z * cos;
    const wantFacing = body.facing + turn;
    const far = Math.hypot(wantX - foot.x, wantZ - foot.z);
    const aside = Math.abs(wrap(wantFacing - foot.facing));
    // One at a time, but for one that would be left far behind.
    const late = this.local(foot, body, sin, cos)[1] < -0.42;
    if (!foot.step && (!other.step || (late && other.step.t > 0.45)) && (far > OFF || aside > TURNED)) {
      foot.step = { t: 0, seconds: 0.3 + Math.min(0.16, far * 0.3), x: foot.x, z: foot.z, facing: foot.facing, y: foot.at.y, pitch: foot.pitch, toe: foot.toe };
    }
    // Left behind, it is up on its toes.
    foot.pitch = heelUp(this.local(foot, body, sin, cos)[1]);
    foot.toe = foot.pitch * 0.8;
    let up = Math.sin(foot.pitch) * HEEL;
    if (foot.step) {
      const { step } = foot;
      step.t = Math.min(1, step.t + dt / step.seconds);
      const k = step.t * step.t * (3 - 2 * step.t);
      foot.x = step.x + (wantX - step.x) * k;
      foot.z = step.z + (wantZ - step.z) * k;
      foot.facing = step.facing + wrap(wantFacing - step.facing) * k;
      up = step.y * (1 - k) + Math.sin(step.t * Math.PI) * (0.025 + Math.min(0.05, Math.hypot(wantX - step.x, wantZ - step.z) * 0.15));
      foot.pitch = step.pitch * (1 - k) + Math.sin(step.t * Math.PI) * 0.28 * (1 - step.t);
      foot.toe = step.toe * (1 - k);
      if (step.t === 1) foot.step = null;
    }
    const [lx, lz] = this.local(foot, body, sin, cos);
    foot.at.set(lx, up, lz);
    foot.turn = wrap(foot.facing - body.facing);
    foot.planted = !foot.step;
  }

  private local(foot: Standing, body: { x: number; z: number }, sin: number, cos: number): [number, number] {
    const [dx, dz] = [foot.x - body.x, foot.z - body.z];
    return [dx * cos - dz * sin, dx * sin + dz * cos];
  }

  private put(foot: Standing, body: { x: number; z: number; facing: number }, sin: number, cos: number, x: number, z: number, turn: number): void {
    foot.x = body.x + x * cos + z * sin;
    foot.z = body.z - x * sin + z * cos;
    foot.facing = body.facing + turn;
  }
}

const placed = (): Standing => ({ at: new THREE.Vector3(), turn: 0, pitch: 0, toe: 0, planted: true, x: 0, z: 0, facing: 0, off: new THREE.Vector2(), offTurn: 0, duty: 0.5, step: null });
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** From the toes to the ankle, m: how high the ankle comes as the heel does. */
const HEEL = 0.135;
/** How far the heel is up of a foot on the ground this far ahead (+) or behind (-): as far as the leg needs. */
const heelUp = (ahead: number) => 0.85 * THREE.MathUtils.smoothstep(-ahead, 0.24, 0.6);
