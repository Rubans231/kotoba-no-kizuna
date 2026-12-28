import * as THREE from 'three';
import { Loose } from './keys';

/**
 * What of a body is soft: it stays behind as the body moves, swings past and
 * settles. In two layers, one on the other: the lower one, by the bones, moves
 * little and quickly; the upper one, which is whatever stands out the most,
 * more, later and for longer. Drawn out as it goes up or down, and as much
 * narrower. Offsets are soft at their ends: it never goes further than it
 * should, and never stops hard.
 */

export interface FleshLook {
  /** Of the lower layer and the upper: how quickly it swings (Hz), how soon it stops (under 1), how much of a push it takes, and how far it goes at most, m. */
  under: [hertz: number, damping: number, share: number, most: number];
  over: [hertz: number, damping: number, share: number, most: number];
}

/** A push harder than this is someone being put somewhere, m/s. */
const HARDEST = 2.5;
const AXES = ['x', 'y', 'z'] as const;
/** How far each way, to up and down: least out and in, or what is round comes to a point. */
const WAYS = { x: 0.7, y: 1, z: 0.35 };

class Layer {
  private readonly bone: THREE.Object3D;
  private readonly rest: THREE.Vector3;
  private readonly swing: Record<'x' | 'y' | 'z', Loose>;
  private readonly share: number;
  private readonly most: number;

  constructor(bone: THREE.Object3D, [hertz, damping, share, most]: FleshLook['under']) {
    this.bone = bone;
    this.rest = bone.position.clone();
    // To the sides it is held more than up and down.
    this.swing = { x: new Loose(hertz * 1.25, damping * 1.2), y: new Loose(hertz, damping), z: new Loose(hertz * 1.12, damping * 1.1) };
    this.share = share;
    this.most = most;
  }

  /** `push`: how its speed changed, in the space it hangs in. What it does to the layer over it is left in there. */
  step(push: THREE.Vector3, dt: number): void {
    for (const axis of AXES) {
      const loose = this.swing[axis];
      const before = loose.speed;
      loose.push(-push[axis] * this.share);
      loose.to(0, dt);
      this.bone.position[axis] = this.rest[axis] + within(loose.value, this.most * WAYS[axis]);
      // The next one feels this one move too.
      push[axis] += (loose.speed - before) * 0.25;
    }
    const drawn = within(this.swing.y.speed * 0.10, 0.09);
    this.bone.scale.set(1 - drawn * 0.5, 1 + drawn, 1 - drawn * 0.5);
  }
}

export class Flesh {
  private readonly parts: { anchor: THREE.Object3D; rest: THREE.Vector3; layers: Layer[]; at: THREE.Vector3; speed: THREE.Vector3 }[] = [];
  private readonly now = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private begun = false;

  /** `under` hangs on the body, `over` on it. */
  add(under: THREE.Object3D, over: THREE.Object3D, look: FleshLook): void {
    this.parts.push({ anchor: under.parent as THREE.Object3D, rest: under.position.clone(), layers: [new Layer(under, look.under), new Layer(over, look.over)], at: new THREE.Vector3(), speed: new THREE.Vector3() });
  }

  /** The body's world matrices are up to date; these bones' are not, after. */
  update(dt: number): void {
    if (dt <= 0) return;
    for (const part of this.parts) {
      this.now.copy(part.rest).applyMatrix4(part.anchor.matrixWorld);
      const speed = this.push.subVectors(this.now, part.at).divideScalar(dt);
      part.at.copy(this.now);
      const [x, y, z] = [speed.x, speed.y, speed.z];
      this.push.sub(part.speed);
      part.speed.set(x, y, z);
      if (!this.begun || this.push.length() > HARDEST * 4) {
        // Put there: it comes along as it is.
        this.push.set(0, 0, 0);
        part.speed.set(0, 0, 0);
      }
      this.push.clampLength(0, HARDEST).applyQuaternion(part.anchor.getWorldQuaternion(this.turn).invert());
      for (const layer of part.layers) layer.step(this.push, dt);
    }
    this.begun = true;
  }
}

/** As it is when small, and never further than `most`. */
const within = (value: number, most: number) => (value * most) / (most + Math.abs(value));
