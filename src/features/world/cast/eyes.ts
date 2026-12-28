import * as THREE from 'three';
import { Loose } from './keys';

/**
 * The lights in someone's eyes, loose in them: as the head moves, turns or
 * looks elsewhere they stay behind, swing past and settle. The large one is
 * heavy and slow, the small ones are quick and go the other way in a turn, so
 * that the eye has a depth; what goes up and down squashes the large one, and
 * so does every blink. Places are in widths of the iris, to their own left and up.
 */
export class EyeLights {
  readonly shine = { x: 0, y: 0 };
  readonly glints = { x: 0, y: 0 };
  /** The large one wider (+) or taller. */
  wobble = 0;
  private readonly large = { x: new Loose(2.4, 0.2), y: new Loose(2.8, 0.18) };
  private readonly small = { x: new Loose(4.2, 0.24), y: new Loose(4.8, 0.22) };
  private readonly squash = new Loose(3.6, 0.16);
  private readonly at = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly now = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  private readonly faces = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly jolt = new THREE.Vector3();
  private readonly gaze = { x: 0, y: 0 };
  private shut = false;
  private begun = false;

  /** `head`: its world matrix up to date. `gazeX`, `gazeY`: where they look, -1 to 1. `blinking`: the lids are coming down. */
  update(t: number, dt: number, head: THREE.Object3D, gazeX: number, gazeY: number, blinking: boolean): void {
    if (dt <= 0) return;
    this.now.setFromMatrixPosition(head.matrixWorld);
    head.getWorldQuaternion(this.faces);
    // Put somewhere else: they didn't move there.
    const jumped = !this.begun || this.now.distanceToSquared(this.at) > 1;
    const went = this.at.subVectors(this.now, this.at).divideScalar(dt);
    if (jumped) went.set(0, 0, 0);
    const jolt = this.jolt.subVectors(went, this.speed);
    if (jumped) jolt.set(0, 0, 0);
    jolt.clampLength(0, 2).applyQuaternion(this.turn.copy(this.faces).invert());
    this.speed.copy(went);
    // How fast it turns: half of a small turn is its sine.
    this.facing.invert().multiply(this.faces);
    const rate = jumped ? 0 : (2 / dt) * Math.sign(this.facing.w || 1);
    const nods = clamp(this.facing.x * rate, 6);
    const turns = clamp(this.facing.y * rate, 6);
    const [lookedX, lookedY] = jumped ? [0, 0] : [clamp(gazeX - this.gaze.x, 0.5), clamp(gazeY - this.gaze.y, 0.5)];
    for (const [light, share] of [[this.large, 1], [this.small, 0.75]] as const) {
      light.x.push((-jolt.x * 0.7 - lookedX * 1.1) * share);
      light.y.push((-jolt.y * 0.62 - lookedY * 0.9) * share);
    }
    // Never quite still, as what is wet isn't.
    this.shine.x = within(this.large.x.to(clamp(-turns * 0.02, 0.06) + Math.sin(t * 1.9) * 0.006, dt), 0.11);
    this.shine.y = within(this.large.y.to(clamp(nods * 0.02, 0.06) + Math.sin(t * 1.3 + 1) * 0.006, dt), 0.11);
    this.glints.x = within(this.small.x.to(clamp(turns * 0.014, 0.05) + Math.sin(t * 2.7 + 2) * 0.008, dt), 0.09);
    this.glints.y = within(this.small.y.to(clamp(-nods * 0.014, 0.05) + Math.sin(t * 2.2) * 0.008, dt), 0.09);
    if (blinking && !this.shut) this.squash.push(2.6);
    this.shut = blinking;
    this.squash.push(jolt.y * 1.2);
    this.wobble = within(this.squash.to(0, dt), 0.3);
    this.at.copy(this.now);
    this.facing.copy(this.faces);
    this.gaze.x = gazeX;
    this.gaze.y = gazeY;
    this.begun = true;
  }
}

const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value));
/** As it is when small, and never further than `most`. */
const within = (value: number, most: number) => (value * most) / (most + Math.abs(value));
