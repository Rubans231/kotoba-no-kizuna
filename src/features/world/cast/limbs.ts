import * as THREE from 'three';
import type { Bone, Model } from './model';

/** Two bones and where their end should be: the joint between follows. */
class Limb {
  protected readonly upper: number;
  protected readonly lower: number;
  private readonly restUpper = new THREE.Matrix4();
  private readonly restLower = new THREE.Matrix4();
  private readonly frame = new THREE.Matrix4();
  private readonly joint = new THREE.Vector3();
  private readonly down = new THREE.Vector3();
  private readonly away = new THREE.Vector3();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  protected readonly first = new THREE.Quaternion();
  protected readonly second = new THREE.Quaternion();

  /** `along`: the first bone to the joint, and the joint to the end, both in the first bone's space as modelled; `ahead`: the way the joint bends there. */
  constructor(along: THREE.Vector3, beyond: THREE.Vector3, ahead: THREE.Vector3) {
    this.upper = along.length();
    this.lower = beyond.length();
    this.basis(this.restUpper, along, ahead).invert();
    this.basis(this.restLower, beyond, ahead).invert();
  }

  /** How far the end is from the start at most. */
  get length(): number {
    return this.upper + this.lower;
  }

  /** `to`: the end, from the start; `bend`: which way the joint goes. Both turns, in the space they are in. */
  protected solve(to: THREE.Vector3, bend: THREE.Vector3): void {
    const far = THREE.MathUtils.clamp(to.length(), Math.abs(this.upper - this.lower) + 0.02, this.length * 0.997);
    this.down.copy(to).normalize();
    this.away.copy(bend).addScaledVector(this.down, -bend.dot(this.down)).normalize();
    const cos = (this.upper ** 2 + far ** 2 - this.lower ** 2) / (2 * this.upper * far);
    this.joint.copy(this.down).multiplyScalar(cos * this.upper).addScaledVector(this.away, Math.sqrt(Math.max(0, 1 - cos * cos)) * this.upper);
    this.first.setFromRotationMatrix(this.basis(this.frame, this.joint, this.away).multiply(this.restUpper));
    this.down.multiplyScalar(far).sub(this.joint);
    this.second.setFromRotationMatrix(this.basis(this.frame, this.down, this.away).multiply(this.restLower));
  }

  /** Axes with y up the limb, z towards `ahead`. */
  private basis(out: THREE.Matrix4, along: THREE.Vector3, ahead: THREE.Vector3): THREE.Matrix4 {
    this.y.copy(along).normalize().negate();
    this.x.crossVectors(this.y, ahead).normalize();
    this.z.crossVectors(this.x, this.y);
    return out.makeBasis(this.x, this.y, this.z);
  }
}

/** A leg, bent so that its foot is where it should be. */
export class Leg extends Limb {
  private readonly hip: Bone;
  private readonly knee: Bone;
  private readonly ankle: Bone;
  private readonly toe: Bone;
  private readonly hips: Bone;
  private readonly to = new THREE.Vector3();
  private readonly bend = new THREE.Vector3();
  private readonly body = new THREE.Quaternion();
  private readonly foot = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();

  constructor(model: Model, side: 'L' | 'R') {
    super(model.bone(`knee${side}`).place, model.bone(`foot${side}`).place, new THREE.Vector3(0, 0, 1));
    this.hips = model.bone('hips');
    this.hip = model.bone(`leg${side}`);
    this.knee = model.bone(`knee${side}`);
    this.ankle = model.bone(`foot${side}`);
    this.toe = model.bone(`toe${side}`);
  }

  /**
   * The ankle to `target`, in the space the hips are in; `out`: which way the
   * knee turns out, and `toes` the foot; `pitch`: the toes down; `bent`: the toes bent back.
   */
  reach(target: THREE.Vector3, out: number, toes: number, pitch: number, bent: number): void {
    this.body.copy(this.hips.object.quaternion).invert();
    this.to.copy(target).sub(this.hips.object.position).applyQuaternion(this.body).sub(this.hip.object.position);
    this.bend.set(Math.sin(out), 0, Math.cos(out)).applyQuaternion(this.body);
    this.solve(this.to, this.bend);
    this.hip.object.quaternion.copy(this.first);
    this.knee.object.quaternion.copy(this.first).invert().multiply(this.second);
    // The foot as the ground has it, whatever the leg does.
    this.foot.setFromEuler(this.euler.set(pitch, toes, 0, 'YXZ'));
    this.ankle.object.quaternion.copy(this.second).invert().multiply(this.body).multiply(this.foot);
    this.toe.object.quaternion.setFromEuler(this.euler.set(-bent, 0, 0));
  }
}

/** An arm, brought from whatever it was doing to where its hand should be. */
export class Arm extends Limb {
  private readonly shoulder: Bone;
  private readonly arm: Bone;
  private readonly elbow: Bone;
  private readonly to = new THREE.Vector3();
  private readonly bend = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();
  private readonly local = new THREE.Quaternion();

  constructor(model: Model, side: 'L' | 'R') {
    const arm = model.bone(`arm${side}`);
    const elbow = model.bone(`elbow${side}`);
    // The elbow bends so that the hand comes forward: it itself goes back.
    super(elbow.place, model.bone(`hand${side}`).place, new THREE.Vector3(0, 0, -1));
    this.shoulder = model.bone(`shoulder${side}`);
    this.arm = arm;
    this.elbow = elbow;
  }

  /** The wrist to `target` and the elbow towards `pole`, both in the world, as much as `share` (0 to 1). The shoulder's matrix is up to date. */
  reach(target: THREE.Vector3, pole: THREE.Vector3, share: number): void {
    if (share <= 0.001) return;
    this.inverse.copy(this.shoulder.object.matrixWorld).invert();
    this.to.copy(target).applyMatrix4(this.inverse).sub(this.arm.object.position);
    this.bend.copy(pole).applyMatrix4(this.inverse).sub(this.arm.object.position);
    this.solve(this.to, this.bend);
    this.arm.object.quaternion.slerp(this.first, share);
    this.elbow.object.quaternion.slerp(this.local.copy(this.first).invert().multiply(this.second), share);
  }
}
