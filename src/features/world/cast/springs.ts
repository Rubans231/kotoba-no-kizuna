import * as THREE from 'three';

/**
 * What hangs and swings on someone: hair, a cord in it, a coat's tails, a
 * skirt. Chains of bones that go with the body and turn with it, pulled back to how they were
 * modelled, down by their weight, and away by the air they go through; kept
 * out of the body. They move in steps of the same length, and going fast is a
 * wind and not a jump, so they swing the same at any frame rate. A joint never
 * bends further than it should, whatever happens.
 */

export interface SpringLook {
  /** How strongly it goes back to its shape, 1/s². */
  stiff: number;
  /** What it loses of its speed, 1/s. */
  drag: number;
  /** m/s² downwards. */
  weight: number;
  /** How the air catches it: m/s² for each m/s through it. */
  air: number;
  /** Its thickness, for what it lies against. */
  radius: number;
  /** How far a joint bends from how it was modelled, radians. */
  limit: number;
  /** How much of the body's own turning it goes along with at once, 0 to 1: the rest is its swing. */
  follow: number;
}

/** A round-ended stick it can't go into, from one bone's place to another's. */
export interface Capsule {
  from: THREE.Object3D;
  to: THREE.Object3D;
  radius: number;
}

/** What a skirt goes round: cloth lies across the legs and never between them. */
export interface Drape {
  /** What it hangs from: the way out is away from its middle. */
  middle: THREE.Object3D;
  /** Each leg, from the hip down. */
  legs: THREE.Object3D[][];
  radius: number;
}

interface Joint {
  bone: THREE.Object3D;
  /** To the next joint, in this one's space. */
  rest: THREE.Vector3;
  length: number;
  tip: THREE.Vector3;
  before: THREE.Vector3;
}

interface Chain {
  joints: Joint[];
  look: SpringLook;
  against: Capsule[];
  drape?: Drape;
  /** Away from the middle, as modelled, in its space. */
  out: THREE.Vector3;
}

const STEP = 1 / 90;
/** Moved further than this at once, it didn't walk there: everything hangs still again. */
const JUMPED = 2;
/** Air faster than this doesn't pull harder, m/s. */
const FASTEST = 9;
const PUT = 15;
/** A skirt lies on what of a leg is within this of its own height, m; looked for at so many places along each bone. */
const NEAR = 0.09;
const PLACES = 6;
const STRAIGHT = new THREE.Quaternion();
const ACROSS = new THREE.Vector3(1, 0, 0);
/** How far a skirt's front turns forward when they sit, radians. */
const LAP = 1.5;

export class Springs {
  private readonly chains: Chain[] = [];
  private readonly at = new THREE.Vector3();
  private readonly last = new THREE.Vector3();
  private readonly went = new THREE.Vector3();
  /** The air as the body feels it: the wind, less its own way. */
  private readonly air = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  private readonly faced = new THREE.Quaternion();
  private readonly turned = new THREE.Quaternion();
  private readonly part = new THREE.Quaternion();
  private left = 0;
  private lap = 0;
  private fresh = true;
  // Scratch.
  private readonly head = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly bent = new THREE.Quaternion();
  private readonly lie = new THREE.Quaternion();
  private readonly want = new THREE.Vector3();
  private readonly now = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();

  /** Bones one under the other, from the one that stays to the tip. */
  add(bones: THREE.Object3D[], look: SpringLook, against: Capsule[] = [], drape?: Drape): void {
    const joints = bones.map((bone, k) => {
      const rest = (bones[k + 1] ?? bone).position.clone();
      return { bone, rest, length: rest.length(), tip: new THREE.Vector3(), before: new THREE.Vector3() };
    });
    const out = bones[0].position.clone().setY(0).normalize();
    this.chains.push({ joints, look, against, drape, out });
  }

  /** `body`: what it all hangs on, its world matrices up to date. `wind`, m/s. `floor`: nothing hangs lower; `seat`: nor anything that lies on what they sit on. `lap`: how far they sit, 0 to 1: a skirt's front lies forward over it. */
  update(dt: number, body: THREE.Object3D, wind: THREE.Vector3, floor: number, seat = floor, lap = 0): void {
    this.at.setFromMatrixPosition(body.matrixWorld);
    this.went.subVectors(this.at, this.last);
    this.last.copy(this.at);
    body.getWorldQuaternion(this.facing);
    // What the body turned since.
    this.turned.copy(this.facing).multiply(this.part.copy(this.faced).invert());
    this.faced.copy(this.facing);
    if (this.fresh || this.went.length() > JUMPED) {
      this.fresh = false;
      this.left = 0;
      this.speed.set(0, 0, 0);
      this.settle();
      return;
    }
    // Evened out: a frame is a little longer or shorter than the last.
    if (dt > 0) {
      // Faster than anyone goes: put somewhere (a seat), not blown there.
      const fast = this.went.length() / dt;
      this.speed.lerp(this.a.copy(this.went).divideScalar(dt).clampLength(0, fast > PUT ? 0 : FASTEST), 1 - Math.exp(-18 * dt));
    }
    this.air.copy(wind).sub(this.speed);
    this.lap = lap;
    this.left = Math.min(this.left + dt, STEP * 9);
    const steps = Math.floor(this.left / STEP);
    this.left -= steps * STEP;
    for (const chain of this.chains) {
      this.part.identity().slerp(this.turned, chain.look.follow);
      for (const joint of chain.joints) {
        for (const p of [joint.tip, joint.before]) p.add(this.went).sub(this.at).applyQuaternion(this.part).add(this.at);
      }
      // No step fell in this frame: the bones still follow the body.
      for (let k = 0; k < Math.max(1, steps); k++) this.swing(chain, steps > 0 ? STEP : 0, chain.drape ? floor : seat);
    }
  }

  /** As modelled, hanging still. */
  private settle(): void {
    for (const { joints } of this.chains) {
      this.start(joints[0]);
      for (const joint of joints) {
        joint.bone.quaternion.identity();
        joint.tip.copy(joint.rest).applyQuaternion(this.turn).add(this.head);
        joint.before.copy(joint.tip);
        this.head.copy(joint.tip);
      }
    }
  }

  private start(first: Joint): void {
    const parent = first.bone.parent as THREE.Object3D;
    this.head.copy(first.bone.position).applyMatrix4(parent.matrixWorld);
    parent.getWorldQuaternion(this.turn);
  }

  private swing({ joints, look, against, drape, out }: Chain, h: number, floor: number): void {
    this.start(joints[0]);
    const keep = Math.exp(-look.drag * h);
    // Over a lap the first joint turns forward with the thighs, the more the further in front it hangs.
    const over = drape ? this.lap * LAP * Math.sqrt(Math.max(0, out.z)) : 0;
    if (over > 0) this.turn.multiply(this.lie.setFromAxisAngle(ACROSS, -over));
    for (const joint of joints) {
      const { tip, before, rest, length } = joint;
      this.want.copy(rest).applyQuaternion(this.turn).add(this.head);
      if (h > 0) {
        this.now.copy(tip);
        tip.addScaledVector(this.a.subVectors(tip, before), keep);
        tip.addScaledVector(this.a.subVectors(this.want, this.now), Math.min(0.9, look.stiff * h * h));
        tip.y -= look.weight * h * h;
        tip.addScaledVector(this.air, look.air * h * h);
        before.copy(this.now);
      }
      this.hold(tip, length);
      for (const capsule of against) this.keepOut(tip, capsule, look.radius);
      if (tip.y < floor + look.radius) tip.y = floor + look.radius;
      this.hold(tip, length);
      if (drape) {
        // Out, and at its length again, which brings it in a little: twice is near enough.
        for (let k = 0; k < 2; k++) {
          this.layOver(tip, before, out, drape, look.radius);
          this.hold(tip, length);
        }
      }
      // The bone's turn, from how it was modelled to there.
      this.a.copy(rest).normalize();
      this.b.subVectors(tip, this.head).normalize().applyQuaternion(this.bent.copy(this.turn).invert());
      joint.bone.quaternion.setFromUnitVectors(this.a, this.b);
      const bend = 2 * Math.acos(Math.min(1, Math.abs(joint.bone.quaternion.w)));
      if (bend > look.limit) {
        joint.bone.quaternion.slerp(STRAIGHT, 1 - look.limit / bend);
        tip.copy(rest).applyQuaternion(this.bent.copy(this.turn).multiply(joint.bone.quaternion)).add(this.head);
        // It stopped there: it doesn't push on.
        before.lerp(tip, 0.5);
      }
      this.turn.multiply(joint.bone.quaternion);
      if (over > 0 && joint === joints[0]) joint.bone.quaternion.premultiply(this.lie);
      this.head.copy(tip);
    }
  }

  /** At its length from the joint above. */
  private hold(tip: THREE.Vector3, length: number): void {
    this.a.subVectors(tip, this.head);
    const far = this.a.length();
    if (far > 1e-6) tip.copy(this.head).addScaledVector(this.a, length / far);
  }

  /** Out as far as the leg that is furthest out on its side, at its height. */
  private layOver(tip: THREE.Vector3, before: THREE.Vector3, out: THREE.Vector3, { middle, legs, radius }: Drape, thick: number): void {
    this.c.copy(out).transformDirection(middle.matrixWorld).setY(0).normalize();
    let furthest = -Infinity;
    for (const leg of legs) {
      for (let k = 1; k < leg.length; k++) {
        this.a.setFromMatrixPosition(leg[k - 1].matrixWorld);
        this.b.setFromMatrixPosition(leg[k].matrixWorld);
        for (let j = 0; j < PLACES; j++) {
          this.now.lerpVectors(this.a, this.b, j / (PLACES - 1));
          if (Math.abs(this.now.y - tip.y) < NEAR) furthest = Math.max(furthest, this.now.dot(this.c));
        }
      }
    }
    const short = furthest + radius + thick - tip.dot(this.c);
    // Laid there, not thrown.
    if (short > 0) for (const p of [tip, before]) p.addScaledVector(this.c, short);
  }

  private keepOut(tip: THREE.Vector3, { from, to, radius }: Capsule, thick: number): void {
    this.a.setFromMatrixPosition(from.matrixWorld);
    this.b.setFromMatrixPosition(to.matrixWorld).sub(this.a);
    const along = THREE.MathUtils.clamp(this.c.subVectors(tip, this.a).dot(this.b) / Math.max(1e-6, this.b.lengthSq()), 0, 1);
    this.c.copy(this.a).addScaledVector(this.b, along);
    this.a.subVectors(tip, this.c);
    const far = this.a.length();
    if (far < radius + thick && far > 1e-6) tip.copy(this.c).addScaledVector(this.a, (radius + thick) / far);
  }
}
