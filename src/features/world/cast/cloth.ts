import * as THREE from 'three';

/**
 * A skirt: one piece of cloth, all the way round and from the waistband to the
 * hem. Points in columns, each held to the one above at its length and to its
 * neighbours loosely; they have weight, stay behind as the hips move, and
 * swing on; the air lifts them and sends waves round. A leg doesn't push it
 * away when it gets there: it is carried up before, the nearer the more, and
 * slides off. It never fills like a bell: there is only so much cloth round
 * her, and where one side is carried out the others are drawn in. What is drawn is evened out round the ring, so it is as smooth
 * as cloth is. In steps of the same length, the same at any frame rate; going
 * fast is a wind, not a jump.
 */

export interface ClothLook {
  /** How strongly it goes back to its cut, at the waist and at the hem, 1/s². */
  stiff: [waist: number, hem: number];
  /** What it loses of its speed, 1/s. */
  drag: number;
  /** m/s² downwards, beyond what its cut already hangs like. */
  weight: number;
  /** How the air catches it at the hem: m/s² for each m/s through it. */
  air: number;
  /** How much of the body's own turning it goes along with at once: the rest swirls. */
  follow: number;
  /** How much of the hips' going up and down it goes along with at once: without, it opens at every step. */
  ride: number;
  /** How much further out the whole ring may stand than it is cut, at the hem, m. */
  open: number;
  /** How thick the legs are for it, at the hip and at the knee, m. */
  thigh: [hip: number, knee: number];
}

const STEP = 1 / 120;
const MOST_STEPS = 14;
/** Faster than this nobody goes: they were put there, m/s. */
const PUT = 15;
const JUMPED = 2;
const FASTEST = 5.5;
/** From so far off a leg begins to lift it, m: hardly at all when it stands, so that the cloth hangs down by it; further the quicker it comes. */
const SOFT: [still: number, quick: number] = [0.014, 0.08];
/** So quick, m/s. */
const QUICK = 2.2;
/** Of the legs, what is within this of its own height counts, m. */
const NEAR = 0.19;
const PLACES = 6;
/** How far what is round stands out from its middle, m. */
const LUMP = 0.040;
/** How far each joint may turn from its cut, from the waist down, radians. */
const LIMITS = [0.85, 1.2, 1.35, 1.4, 1.4];

/** How much of its way out it keeps from each joint to the next: it falls on in a line, and doesn't drop as from a shelf. */
const LINE = 0.75;

/** By itself it swings so far from its cut, radians, and further only with a leg under it; how quickly it is kept to that, of a step. */
const SWING = 0.42;
const KEPT = 0.22;

const DOWN = new THREE.Vector3(0, -1, 0);

export class Cloth {
  private readonly columns: THREE.Object3D[][];
  private readonly hips: THREE.Object3D;
  private readonly legs: THREE.Object3D[][];
  private readonly look: ClothLook;
  private readonly levels: number;
  /** As it is cut, in the hips' space: where each column begins, each joint's way to the next, and the way out. */
  private readonly roots: THREE.Vector3[];
  private readonly cut: THREE.Vector3[][];
  private readonly lengths: number[][];
  private readonly out: THREE.Vector3[];
  private readonly fold: THREE.Quaternion[];
  /** Between neighbours at each height. */
  private readonly apart: number[][];
  private readonly at: THREE.Vector3[][];
  private readonly before: THREE.Vector3[][];
  private readonly shown: THREE.Vector3[][];
  private readonly lumps: THREE.Vector3[] = [];
  private readonly bones: { from: THREE.Vector3; to: THREE.Vector3 }[];
  // The body, now and at the last step.
  private readonly place = new THREE.Vector3();
  private readonly went = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly facing = new THREE.Quaternion();
  private readonly turned = new THREE.Quaternion();
  private readonly part = new THREE.Quaternion();
  private readonly middle = new THREE.Vector3();
  private readonly middleWas = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();
  private readonly tiltWas = new THREE.Quaternion();
  private readonly air = new THREE.Vector3();
  private left = 0;
  private clock = 0;
  private lap = 0;
  private fresh = true;
  private soft = SOFT[0];
  // Scratch.
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();

  /** `columns`: bones from the waist down, in order round the body, all from the hips; `legs`: each from the hip to the foot. */
  constructor(columns: THREE.Object3D[][], hips: THREE.Object3D, legs: THREE.Object3D[][], look: ClothLook) {
    this.columns = columns;
    this.hips = hips;
    this.legs = legs;
    this.look = look;
    this.levels = columns[0].length;
    this.roots = columns.map((bones) => bones[0].position.clone());
    this.cut = columns.map((bones) => bones.map((bone, j) => (bones[j + 1] ?? bone).position.clone()));
    this.lengths = this.cut.map((ways) => ways.map((way) => way.length()));
    this.out = this.roots.map((root) => root.clone().setY(0).normalize());
    this.fold = columns.map(() => new THREE.Quaternion());
    const grid = () => columns.map((bones) => Array.from({ length: bones.length + 1 }, () => new THREE.Vector3()));
    this.at = grid();
    this.before = grid();
    this.shown = grid();
    const rest = grid();
    rest.forEach((column, c) => column.forEach((p, j) => (j ? p.copy(column[j - 1]).add(this.cut[c][j - 1]) : p.copy(this.roots[c]))));
    this.apart = rest.map((column, c) => column.map((p, j) => p.distanceTo(rest[(c + 1) % rest.length][j])));
    this.bones = legs.flatMap((leg) => leg.slice(1).map(() => ({ from: new THREE.Vector3(), to: new THREE.Vector3() })));
  }

  /** `body`: what goes over the ground and turns, world matrices up to date. `wind`, m/s. `floor`: nothing is lower. `lap`: how far they sit, 0 to 1, and `seat`: on what. `under`: round things it lies over, besides the legs. */
  update(dt: number, body: THREE.Object3D, wind: THREE.Vector3, floor: number, lap = 0, seat = floor, under: THREE.Object3D[] = []): void {
    this.a.setFromMatrixPosition(body.matrixWorld);
    this.went.subVectors(this.a, this.place);
    this.place.copy(this.a);
    body.getWorldQuaternion(this.q);
    this.turned.copy(this.q).multiply(this.r.copy(this.facing).invert());
    this.facing.copy(this.q);
    this.middleWas.copy(this.middle).add(this.went);
    this.tiltWas.copy(this.tilt);
    this.middle.setFromMatrixPosition(this.hips.matrixWorld);
    this.hips.getWorldQuaternion(this.tilt);
    this.lap = lap;
    let k = 0;
    let quickest = 0;
    for (const leg of this.legs) {
      for (let j = 1; j < leg.length; j++, k++) {
        // The knees, against the hips.
        if (j === 1) quickest = Math.max(quickest, this.a.setFromMatrixPosition(leg[j].matrixWorld).sub(this.middle).distanceTo(this.b.subVectors(this.bones[k].to, this.middleWas).add(this.went)));
        this.bones[k].from.setFromMatrixPosition(leg[j - 1].matrixWorld);
        this.bones[k].to.setFromMatrixPosition(leg[j].matrixWorld);
      }
    }
    while (this.lumps.length < under.length) this.lumps.push(new THREE.Vector3());
    under.forEach((lump, n) => this.lumps[n].setFromMatrixPosition(lump.matrixWorld));
    // Sitting, it is cut another way: forward over the thighs, out over the seat.
    this.out.forEach((out, c) => {
      // In front and at the sides along the thighs, falling off them; behind flat on the seat, and spread a little.
      const behind = THREE.MathUtils.smoothstep(-out.z, 0.15, 0.75);
      this.a.set(out.x * 0.42, -0.42 - Math.abs(out.x) * 0.30, 1).normalize();
      this.b.set(out.x * 0.9, -0.62, out.z).normalize();
      this.fold[c].identity().slerp(this.q.setFromUnitVectors(DOWN, this.a.lerp(this.b, behind).normalize()), lap);
    });
    if (this.fresh || this.went.length() > JUMPED) {
      this.fresh = false;
      this.left = 0;
      this.speed.set(0, 0, 0);
      this.middleWas.copy(this.middle);
      this.tiltWas.copy(this.tilt);
      this.settle();
      this.pose();
      return;
    }
    if (dt > 0) {
      // Evened out; and put somewhere (on a seat), it wasn't blown there.
      const fast = this.went.length() / dt;
      this.speed.lerp(this.a.copy(this.went).divideScalar(dt).clampLength(0, fast > PUT ? 0 : FASTEST), 1 - Math.exp(-12 * dt));
    }
    if (dt > 0) this.soft += (SOFT[0] + (SOFT[1] - SOFT[0]) * Math.min(1, quickest / dt / QUICK) - this.soft) * (1 - Math.exp(-9 * dt));
    this.air.copy(wind).sub(this.speed);
    this.part.identity().slerp(this.turned, this.look.follow);
    for (const points of [this.at, this.before])
      for (const column of points) for (const p of column) p.add(this.went).sub(this.place).applyQuaternion(this.part).add(this.place);
    const bob = (this.middle.y - this.middleWas.y) * this.look.ride;
    for (const points of [this.at, this.before]) for (const column of points) for (let j = 1; j < column.length; j++) column[j].y += bob;
    this.left = Math.min(this.left + dt, STEP * MOST_STEPS);
    const steps = Math.floor(this.left / STEP);
    this.left -= steps * STEP;
    for (let n = 1; n <= steps; n++) this.step(n / steps, floor, lap, seat);
    this.pose();
  }

  /** Where a column begins, the hips `share` of the way from where they were. */
  private root(out: THREE.Vector3, c: number, share: number): THREE.Vector3 {
    this.r.copy(this.tiltWas).slerp(this.tilt, share);
    return out.copy(this.roots[c]).applyQuaternion(this.r).add(this.a.lerpVectors(this.middleWas, this.middle, share));
  }

  /** A joint's way to the next as it is cut, with the hips as they were turned last. */
  private way(out: THREE.Vector3, c: number, j: number): THREE.Vector3 {
    return out.copy(this.cut[c][j]).applyQuaternion(this.fold[c]).applyQuaternion(this.r);
  }

  private settle(): void {
    this.at.forEach((column, c) => {
      this.root(column[0], c, 1);
      for (let j = 0; j < this.levels; j++) column[j + 1].copy(column[j]).add(this.way(this.b, c, j));
      column.forEach((p, j) => this.before[c][j].copy(p));
    });
  }

  private step(share: number, floor: number, lap: number, seat: number): void {
    const { look, at, before, levels } = this;
    const keep = Math.exp(-look.drag * STEP);
    const h2 = STEP * STEP;
    const count = at.length;
    this.clock += STEP;
    for (let c = 0; c < count; c++) {
      this.root(at[c][0], c, share);
      before[c][0].copy(at[c][0]);
      for (let j = 0; j < levels; j++) {
        const p = at[c][j + 1];
        const down = (j + 1) / levels;
        // As it is cut; but where it is bent above, it goes on a little that way: so a wave runs down it.
        this.way(this.want, c, j);
        if (j > 0) {
          this.b.subVectors(at[c][j], at[c][j - 1]).setLength(this.lengths[c][j]);
          this.want.lerp(this.b, 0.5);
        }
        this.want.add(at[c][j]);
        this.c.copy(p);
        p.addScaledVector(this.a.subVectors(p, before[c][j + 1]), keep);
        const stiff = look.stiff[0] + (look.stiff[1] - look.stiff[0]) * down;
        p.addScaledVector(this.a.subVectors(this.want, this.c), Math.min(0.9, stiff * h2));
        p.y -= look.weight * down * (1 - lap) * h2;
        // The air catches more of it further down, and in gusts that go round.
        const round = (c / count) * Math.PI * 2;
        const gust = 1 + 0.42 * Math.sin(this.clock * 5.2 - round * 2 - down * 2.2) + 0.26 * Math.sin(this.clock * 8.3 + round * 3 - down * 3);
        p.addScaledVector(this.air, look.air * down * gust * h2);
        before[c][j + 1].copy(this.c);
        if (lap < 0.98) this.swing(c, j, KEPT * (1 - lap));
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      this.gather(1 - lap);
      this.hold(0.5);
      for (let c = 0; c < count; c++) {
        for (let j = 0; j < levels; j++) {
          const p = at[c][j + 1];
          if (lap < 0.98) this.lift(p, before[c][j + 1], c, pass ? 0.5 : 0.3, 1 - lap);
          if (lap > 0.05) this.rest(p, before[c][j + 1], lap);
          const lowest = lap > 0.3 && this.out[c].z < 0.1 ? Math.max(floor, seat) : floor;
          if (p.y < lowest + 0.012) p.y = lowest + 0.012;
          this.line(c, j, 0.5 * (1 - lap));
          this.length(at[c][j], p, c, j);
        }
      }
    }
  }

  /** As wide as it is cut, all round together: what stands out further on the whole is taken back everywhere. */
  private gather(much: number): void {
    const count = this.at.length;
    for (let j = 1; j <= this.levels; j++) {
      let mean = 0;
      for (let c = 0; c < count; c++) {
        const out = this.c.copy(this.out[c]).applyQuaternion(this.r);
        this.b.copy(this.at[c][0]);
        for (let k = 0; k < j; k++) this.b.add(this.a.copy(this.cut[c][k]).applyQuaternion(this.r));
        mean += this.a.subVectors(this.at[c][j], this.b).dot(out) / count;
      }
      // Gently at first, and the more the wider it opens: in a sharp turn it swirls, and doesn't fly up.
      const most = Math.max(0, mean - (this.look.open * j) / this.levels);
      const over = most * Math.min(0.7, 0.2 + most * 14) * much;
      if (over <= 0) continue;
      for (let c = 0; c < count; c++) {
        const out = this.c.copy(this.out[c]).applyQuaternion(this.r);
        this.at[c][j].addScaledVector(out, -over);
        // Not thrown in: it only isn't out there.
        this.before[c][j].addScaledVector(out, -over);
      }
    }
  }

  /** Neighbours: never far apart, never through each other. */
  private hold(share: number): void {
    const count = this.at.length;
    for (let j = 1; j <= this.levels; j++) {
      for (let c = 0; c < count; c++) {
        const [p, n] = [this.at[c][j], this.at[(c + 1) % count][j]];
        const wide = this.apart[c][j];
        const far = this.a.subVectors(n, p).length();
        const to = Math.min(wide * 1.22, Math.max(wide * 0.62, far));
        if (far < 1e-6 || to === far) continue;
        this.a.multiplyScalar(((far - to) / far) * share * 0.5);
        p.add(this.a);
        n.sub(this.a);
      }
    }
  }

  /** Carried out, over whichever leg is furthest out on its side at about its height: gently from a little way off. */
  private lift(p: THREE.Vector3, was: THREE.Vector3, c: number, share: number, much: number): void {
    const out = this.c.copy(this.out[c]).applyQuaternion(this.r).setY(0).normalize();
    let furthest = -Infinity;
    this.bones.forEach(({ from, to }, k) => {
      const upper = k % (this.bones.length / this.legs.length) === 0;
      for (let n = 0; n < PLACES; n++) {
        const along = n / (PLACES - 1);
        this.a.lerpVectors(from, to, along);
        const off = Math.abs(this.a.y - p.y) / NEAR;
        if (off >= 1) continue;
        const thick = upper ? this.look.thigh[0] + (this.look.thigh[1] - this.look.thigh[0]) * along : this.look.thigh[1] * 0.86;
        // What is further above or below counts for less: it comes and goes without a step.
        furthest = Math.max(furthest, this.a.dot(out) + thick - off * off * off * 0.20);
      }
    });
    for (const lump of this.lumps) {
      const off = Math.abs(lump.y - p.y) / NEAR;
      if (off < 1) furthest = Math.max(furthest, lump.dot(out) + LUMP - off * off * 0.10);
    }
    const short = furthest - p.dot(out);
    const { soft } = this;
    if (short <= -soft) return;
    const push = (short >= soft ? short : (short + soft) ** 2 / (4 * soft)) * share * much;
    p.addScaledVector(out, push);
    // Most of it is carried, and a little is thrown: it flows on over the knee.
    was.addScaledVector(out, push * 0.88);
  }

  /** Sitting it lies on the thighs, over them and down beside them. */
  private rest(p: THREE.Vector3, was: THREE.Vector3, lap: number): void {
    const each = this.bones.length / this.legs.length;
    for (let k = 0; k < this.bones.length; k += each) {
      const { from, to } = this.bones[k];
      this.a.subVectors(to, from);
      const along = THREE.MathUtils.clamp(this.b.subVectors(p, from).dot(this.a) / Math.max(1e-6, this.a.lengthSq()), 0, 1);
      const thick = (this.look.thigh[0] + (this.look.thigh[1] - this.look.thigh[0]) * along) * lap + 0.004;
      this.b.copy(from).addScaledVector(this.a, along);
      this.a.subVectors(p, this.b);
      const far = this.a.length();
      if (far >= thick || far < 1e-6) continue;
      // Out of it upwards rather than down: it lies on them, not under them.
      this.a.y = Math.max(this.a.y, thick * 0.15);
      p.copy(this.b).addScaledVector(this.a.normalize(), thick);
      was.lerp(p, 0.6);
    }
  }

  /** Back to as far as it swings by itself. */
  private swing(c: number, j: number, much: number): void {
    const p = this.at[c][j + 1];
    const dir = this.a.subVectors(p, this.at[c][j]).normalize();
    const rest = this.way(this.b, c, j).normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(dir.dot(rest), -1, 1));
    if (angle <= SWING) return;
    this.q.setFromUnitVectors(rest, dir).slerp(IDENTITY, 1 - SWING / angle);
    this.want.copy(rest).applyQuaternion(this.q).multiplyScalar(this.lengths[c][j]).add(this.at[c][j]).sub(p).multiplyScalar(much);
    p.add(this.want);
    // It has given up going there, most of it.
    this.before[c][j + 1].addScaledVector(this.want, 0.6);
  }

  /** No steeper under a bend than most of what it is above it. */
  private line(c: number, j: number, much: number): void {
    if (j === 0 || much <= 0) return;
    const column = this.at[c];
    const out = this.c.copy(this.out[c]).applyQuaternion(this.r);
    const above = this.a.subVectors(column[j], column[j - 1]).dot(out) / this.lengths[c][j - 1];
    const short = above * LINE - this.a.subVectors(column[j + 1], column[j]).dot(out) / this.lengths[c][j];
    if (above <= 0 || short <= 0) return;
    const by = short * this.lengths[c][j] * much;
    column[j + 1].addScaledVector(out, by);
    this.before[c][j + 1].addScaledVector(out, by);
  }

  /** At its length from the joint above, and turned no further from its cut than it goes. */
  private length(from: THREE.Vector3, p: THREE.Vector3, c: number, j: number): void {
    const dir = this.a.subVectors(p, from);
    const far = dir.length();
    if (far < 1e-6) return;
    dir.divideScalar(far);
    const rest = this.way(this.b, c, j).normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(dir.dot(rest), -1, 1));
    const most = LIMITS[Math.min(j, LIMITS.length - 1)];
    if (angle > most) {
      this.q.setFromUnitVectors(rest, dir);
      dir.copy(rest).applyQuaternion(this.q.slerp(IDENTITY, 1 - most / angle));
    }
    p.copy(from).addScaledVector(dir, this.lengths[c][j]);
  }

  /** The bones to where it is, evened out with its neighbours. */
  private pose(): void {
    const { at, shown } = this;
    const count = at.length;
    this.r.copy(this.tilt);
    for (let c = 0; c < count; c++) {
      shown[c][0].copy(at[c][0]);
      for (let j = 1; j <= this.levels; j++) {
        // How far each is out of its cut, and not where it is: the ring keeps its width.
        shown[c][j].copy(at[c][j]).multiplyScalar(0.5);
        for (const side of [count - 1, 1]) {
          const n = (c + side) % count;
          this.a.subVectors(at[n][j], at[n][0]).applyQuaternion(this.q.setFromUnitVectors(this.b.copy(this.out[n]).applyQuaternion(this.facing), this.c.copy(this.out[c]).applyQuaternion(this.facing)));
          shown[c][j].addScaledVector(this.a.add(at[c][0]), 0.25);
        }
        // Evened out it may be in a leg again.
        if (this.lap < 0.98) this.lift(shown[c][j], this.want, c, 0.9, 1 - this.lap);
        if (this.lap > 0.05) this.rest(shown[c][j], this.want, this.lap);
      }
    }
    this.hips.getWorldQuaternion(this.tilt);
    this.columns.forEach((bones, c) => {
      this.q.copy(this.tilt);
      bones.forEach((bone, j) => {
        this.a.copy(this.cut[c][j]).normalize();
        this.b.subVectors(shown[c][j + 1], shown[c][j]).normalize().applyQuaternion(this.r.copy(this.q).invert());
        bone.quaternion.setFromUnitVectors(this.a, this.b);
        this.q.multiply(bone.quaternion);
      });
    });
  }

  /** For measuring: how far each point is from the last frame's, say. */
  points(): readonly (readonly THREE.Vector3[])[] {
    return this.at;
  }
}

const IDENTITY = new THREE.Quaternion();
