import * as THREE from 'three';
import type { Capsule } from './springs';

/**
 * Hair, strand by strand. Each hangs by its own weight from where it grows,
 * stiff there and soft to its end, a little heavier or lighter than the next
 * and a little later: so they part as the head moves or the wind takes them,
 * and gather again as it stills. Those of one tail or one side keep together
 * loosely. They bend in one line, never in a kink, and lie on the head, the
 * body and what is worn on it. In steps of the same length, the same at any
 * frame rate; going fast is a wind, not a jump.
 */

export interface StrandLook {
  /** How strongly a joint goes back to how it was laid, at the root and at the tip, 1/s². */
  stiff: [root: number, tip: number];
  /** What it loses of its speed, 1/s. */
  drag: number;
  /** m/s² downwards. */
  weight: number;
  /** How the air catches it: m/s² for each m/s through it. */
  air: number;
  /** How much of the body's own turning it goes along with at once. */
  follow: number;
  /** How much of the head's bobbing and nodding it goes along with at once: all of it, and each step would throw it about. */
  ride: number;
  /** How far a joint bends from the one above, beyond how it was laid, radians. */
  bend: number;
  /** How much further from the middle of its group it goes than it was laid: 0 not at all, 1 twice as far. */
  loose: number;
  /** Its thickness, for what it lies on, m. */
  radius: number;
}

interface Strand {
  bones: THREE.Object3D[];
  rest: THREE.Vector3[];
  lengths: number[];
  look: StrandLook;
  against: Capsule[];
  /** Its own: how stiff, how heavy in the air, and when its gusts come. */
  own: { stiff: number; air: number; phase: number };
  at: THREE.Vector3[];
  before: THREE.Vector3[];
  rootWas: THREE.Vector3;
  root: THREE.Vector3;
}

interface Group {
  strands: Strand[];
  /** At each height: how far each strand was laid from the middle. */
  spread: number[][];
}

interface Held {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius: number;
}

const STEP = 1 / 120;
const MOST_STEPS = 14;
const JUMPED = 2;
const PUT = 15;
const FASTEST = 8;
const IDENTITY = new THREE.Quaternion();

/** The same for the same strand, from 0 to 1. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

export class Strands {
  private readonly groups = new Map<string, Group>();
  private readonly held = new Map<Capsule, Held>();
  private count = 0;
  private readonly place = new THREE.Vector3();
  private readonly went = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly air = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  private readonly turned = new THREE.Quaternion();
  private readonly part = new THREE.Quaternion();
  private left = 0;
  private clock = 0;
  private fresh = true;
  // Scratch.
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();

  get size(): number {
    return this.count;
  }

  /** Bones from the root to the tip. Those of the same `group` keep together. */
  add(group: string, bones: THREE.Object3D[], look: StrandLook, against: Capsule[] = []): void {
    const n = this.count++;
    const rest = bones.map((bone, k) => (bones[k + 1] ?? bone).position.clone());
    const points = () => Array.from({ length: bones.length + 1 }, () => new THREE.Vector3());
    const strand: Strand = {
      bones, rest, look, against,
      lengths: rest.map((way) => way.length()),
      own: { stiff: 0.75 + chance(n) * 0.55, air: 0.72 + chance(n + 50) * 0.56, phase: chance(n + 90) * Math.PI * 2 },
      at: points(), before: points(), rootWas: new THREE.Vector3(), root: new THREE.Vector3(),
    };
    for (const capsule of against) if (!this.held.has(capsule)) this.held.set(capsule, { from: new THREE.Vector3(), to: new THREE.Vector3(), radius: capsule.radius });
    const existing = this.groups.get(group);
    if (existing) existing.strands.push(strand);
    else this.groups.set(group, { strands: [strand], spread: [] });
  }

  /** `body`: what goes over the ground and turns, world matrices up to date. `wind`, m/s. `floor`: nothing hangs lower. */
  update(dt: number, body: THREE.Object3D, wind: THREE.Vector3, floor: number): void {
    this.a.setFromMatrixPosition(body.matrixWorld);
    this.went.subVectors(this.a, this.place);
    this.place.copy(this.a);
    body.getWorldQuaternion(this.q);
    this.turned.copy(this.q).multiply(this.turn.copy(this.facing).invert());
    this.facing.copy(this.q);
    for (const [capsule, held] of this.held) {
      held.from.setFromMatrixPosition(capsule.from.matrixWorld);
      held.to.setFromMatrixPosition(capsule.to.matrixWorld);
    }
    for (const { strands } of this.groups.values())
      for (const strand of strands) {
        strand.rootWas.copy(strand.root).add(this.went);
        strand.root.copy(strand.bones[0].position).applyMatrix4((strand.bones[0].parent as THREE.Object3D).matrixWorld);
      }
    if (this.fresh || this.went.length() > JUMPED) {
      this.fresh = false;
      this.left = 0;
      this.speed.set(0, 0, 0);
      this.settle();
      this.pose();
      return;
    }
    if (dt > 0) {
      const fast = this.went.length() / dt;
      this.speed.lerp(this.a.copy(this.went).divideScalar(dt).clampLength(0, fast > PUT ? 0 : FASTEST), 1 - Math.exp(-7 * dt));
    }
    this.air.copy(wind).sub(this.speed);
    for (const { strands } of this.groups.values())
      for (const { at, before, look, root, rootWas } of strands) {
        this.part.identity().slerp(this.turned, look.follow);
        for (const points of [at, before]) for (const p of points) p.add(this.went).sub(this.place).applyQuaternion(this.part).add(this.place);
        // What the head did beyond that.
        this.a.copy(rootWas).sub(this.place).applyQuaternion(this.part).add(this.place);
        this.b.subVectors(root, this.a).multiplyScalar(look.ride);
        for (const points of [at, before]) for (const p of points) p.add(this.b);
        rootWas.copy(this.a).add(this.b);
      }
    this.left = Math.min(this.left + dt, STEP * MOST_STEPS);
    const steps = Math.floor(this.left / STEP);
    this.left -= steps * STEP;
    for (let n = 1; n <= steps; n++) {
      this.clock += STEP;
      for (const group of this.groups.values()) {
        for (const strand of group.strands) this.swing(strand, n / steps, floor);
        if (group.strands.length > 1) this.gather(group);
      }
    }
    this.pose();
  }

  private begin({ bones }: Strand): void {
    (bones[0].parent as THREE.Object3D).getWorldQuaternion(this.turn);
  }

  private settle(): void {
    for (const group of this.groups.values()) {
      for (const strand of group.strands) {
        this.begin(strand);
        strand.rootWas.copy(strand.root);
        strand.at[0].copy(strand.root);
        strand.rest.forEach((way, j) => strand.at[j + 1].copy(way).applyQuaternion(this.turn).add(strand.at[j]));
        strand.at.forEach((p, j) => strand.before[j].copy(p));
      }
      if (group.spread.length === 0) {
        const most = Math.max(...group.strands.map((s) => s.at.length));
        for (let j = 0; j < most; j++) {
          this.middle(group, j);
          group.spread.push(group.strands.map((s) => (s.at[j] ? s.at[j].distanceTo(this.c) : 0)));
        }
      }
    }
  }

  private swing(strand: Strand, share: number, floor: number): void {
    const { look, own, rest, lengths, at, before, against } = strand;
    const keep = Math.exp(-look.drag * STEP);
    const h2 = STEP * STEP;
    const last = rest.length - 1;
    this.begin(strand);
    at[0].lerpVectors(strand.rootWas, strand.root, share);
    before[0].copy(at[0]);
    for (let j = 0; j <= last; j++) {
      const p = at[j + 1];
      const down = last ? j / last : 1;
      this.want.copy(rest[j]).applyQuaternion(this.turn).add(at[j]);
      this.c.copy(p);
      p.addScaledVector(this.a.subVectors(p, before[j + 1]), keep);
      // Stiff where it grows, and soon not any more.
      const stiff = (look.stiff[1] + (look.stiff[0] - look.stiff[1]) * (1 - down) ** 2.4) * own.stiff;
      p.addScaledVector(this.a.subVectors(this.want, this.c), Math.min(0.9, stiff * h2));
      p.y -= look.weight * h2;
      const gust = 1 + 0.3 * Math.sin(this.clock * 3.7 + own.phase - down * 2.4) + 0.2 * Math.sin(this.clock * 6.9 + own.phase * 2.3 - down * 3.6);
      p.addScaledVector(this.air, look.air * own.air * gust * (0.35 + 0.65 * down) * h2);
      before[j + 1].copy(this.c);
      this.hold(at[j], p, lengths[j]);
      for (const capsule of against) this.lie(p, before[j + 1], this.held.get(capsule) as Held, look.radius);
      if (p.y < floor + look.radius) p.y = floor + look.radius;
      // In one line with the joint above, and never bent further from it than hair does.
      this.dir.subVectors(p, at[j]).normalize();
      this.a.copy(rest[j]).applyQuaternion(this.turn).normalize();
      const angle = Math.acos(THREE.MathUtils.clamp(this.dir.dot(this.a), -1, 1));
      this.q.setFromUnitVectors(this.a, this.dir);
      if (angle > look.bend) {
        this.q.slerp(IDENTITY, 1 - look.bend / angle);
        this.dir.copy(this.a).applyQuaternion(this.q);
        this.b.copy(p);
        p.copy(at[j]).addScaledVector(this.dir, lengths[j]);
        // It stopped there, and doesn't push on.
        before[j + 1].add(this.b.subVectors(p, this.b).multiplyScalar(0.9));
      } else p.copy(at[j]).addScaledVector(this.dir, lengths[j]);
      this.turn.premultiply(this.q);
    }
  }

  private middle({ strands }: Group, j: number): number {
    this.c.set(0, 0, 0);
    let n = 0;
    for (const { at } of strands) {
      if (!at[j]) continue;
      this.c.add(at[j]);
      n++;
    }
    this.c.divideScalar(Math.max(1, n));
    return n;
  }

  /** Those that went too far from the rest are drawn back to it, and all take on a little of how the rest moves. */
  private gather(group: Group): void {
    for (let j = 2; j < group.spread.length; j++) {
      if (this.middle(group, j) < 2) continue;
      this.b.set(0, 0, 0);
      let n = 0;
      for (const { at, before } of group.strands) {
        if (!at[j]) continue;
        this.b.add(at[j]).sub(before[j]);
        n++;
      }
      this.b.divideScalar(n);
      group.strands.forEach((strand, s) => {
        const p = strand.at[j];
        if (!p) return;
        const far = this.a.subVectors(p, this.c).length();
        const most = group.spread[j][s] * (1 + strand.look.loose) + 0.012;
        if (far > most) p.addScaledVector(this.a, -((far - most) / far) * 0.09);
        strand.before[j].addScaledVector(this.a.subVectors(p, strand.before[j]).sub(this.b), 0.018);
      });
    }
  }

  private hold(from: THREE.Vector3, p: THREE.Vector3, length: number): void {
    const far = this.a.subVectors(p, from).length();
    if (far > 1e-6) p.copy(from).addScaledVector(this.a, length / far);
  }

  /** On something round: out of it, and slower along it. */
  private lie(p: THREE.Vector3, was: THREE.Vector3, { from, to, radius }: Held, thick: number): void {
    this.a.subVectors(to, from);
    const along = THREE.MathUtils.clamp(this.b.subVectors(p, from).dot(this.a) / Math.max(1e-6, this.a.lengthSq()), 0, 1);
    this.b.copy(from).addScaledVector(this.a, along);
    this.a.subVectors(p, this.b);
    const far = this.a.length();
    const least = radius + thick;
    if (far >= least || far < 1e-6) return;
    p.copy(this.b).addScaledVector(this.a, least / far);
    was.lerp(p, 0.12);
  }

  private pose(): void {
    for (const { strands } of this.groups.values())
      for (const strand of strands) {
        this.begin(strand);
        strand.bones.forEach((bone, j) => {
          this.a.copy(strand.rest[j]).normalize();
          this.b.subVectors(strand.at[j + 1], strand.at[j]).normalize().applyQuaternion(this.q.copy(this.turn).invert());
          bone.quaternion.setFromUnitVectors(this.a, this.b);
          this.turn.multiply(bone.quaternion);
        });
      }
  }
}
