import * as THREE from 'three';
import type { Bone, HeroModel } from './model';

/** A leg bent so that its foot is where it should be: the knee follows (two bones, solved in the hips' space). */
export class Leg {
  private readonly hip: Bone;
  private readonly knee: Bone;
  private readonly ankle: Bone;
  private readonly toe: Bone;
  private readonly hips: Bone;
  private readonly upper: number;
  private readonly lower: number;
  private readonly restUpper = new THREE.Matrix4();
  private readonly restLower = new THREE.Matrix4();
  // Scratch.
  private readonly to = new THREE.Vector3();
  private readonly bend = new THREE.Vector3();
  private readonly joint = new THREE.Vector3();
  private readonly down = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly frame = new THREE.Matrix4();
  private readonly thigh = new THREE.Quaternion();
  private readonly shin = new THREE.Quaternion();
  private readonly body = new THREE.Quaternion();
  private readonly foot = new THREE.Quaternion();
  private readonly turned = new THREE.Euler();

  constructor(model: HeroModel, side: 'L' | 'R') {
    this.hips = model.bone('hips');
    this.hip = model.bone(`leg${side}`);
    this.knee = model.bone(`knee${side}`);
    this.ankle = model.bone(`foot${side}`);
    this.toe = model.bone(`toe${side}`);
    this.upper = this.knee.place.length();
    this.lower = this.ankle.place.length();
    const ahead = new THREE.Vector3(0, 0, 1);
    this.frameOf(this.restUpper, this.knee.place, ahead);
    this.frameOf(this.restLower, this.ankle.place, ahead);
    this.restUpper.invert();
    this.restLower.invert();
  }

  /** How far the ankle is from the hip at most. */
  get length(): number {
    return this.upper + this.lower;
  }

  /**
   * The ankle to `target`, in the space the hips are in; `out`: which way the
   * knee and the toes turn out; `pitch`: the toes down; `bent`: the toes bent back.
   */
  reach(target: THREE.Vector3, out: number, pitch: number, bent: number): void {
    this.body.copy(this.hips.object.quaternion).invert();
    this.to.copy(target).sub(this.hips.object.position).applyQuaternion(this.body).sub(this.hip.object.position);
    const far = THREE.MathUtils.clamp(this.to.length(), Math.abs(this.upper - this.lower) + 0.02, this.length * 0.998);
    this.to.setLength(far);
    // The knee: in the plane of the leg and the way ahead.
    this.bend.set(Math.sin(out), 0, Math.cos(out)).applyQuaternion(this.body);
    const cos = (this.upper ** 2 + far ** 2 - this.lower ** 2) / (2 * this.upper * far);
    this.down.copy(this.to).normalize();
    this.bend.addScaledVector(this.down, -this.bend.dot(this.down)).normalize();
    this.joint
      .copy(this.down)
      .multiplyScalar(cos * this.upper)
      .addScaledVector(this.bend, Math.sqrt(Math.max(0, 1 - cos * cos)) * this.upper);
    this.thigh.setFromRotationMatrix(this.frameOf(this.frame, this.joint, this.bend).multiply(this.restUpper));
    this.down.copy(this.to).sub(this.joint);
    this.shin.setFromRotationMatrix(this.frameOf(this.frame, this.down, this.bend).multiply(this.restLower));
    this.hip.object.quaternion.copy(this.thigh);
    this.knee.object.quaternion.copy(this.thigh).invert().multiply(this.shin);
    // The foot as the ground has it, whatever the leg does.
    this.foot.setFromEuler(this.turned.set(pitch, out, 0, 'YXZ'));
    this.ankle.object.quaternion.copy(this.shin).invert().multiply(this.body).multiply(this.foot);
    this.toe.object.quaternion.setFromEuler(this.turned.set(-bent, 0, 0));
  }

  /** Axes with y up the limb, z towards `ahead`. */
  private frameOf(out: THREE.Matrix4, along: THREE.Vector3, ahead: THREE.Vector3): THREE.Matrix4 {
    const y = this.side.copy(along).normalize().negate().clone();
    const x = new THREE.Vector3().crossVectors(y, ahead).normalize();
    return out.makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
  }
}
