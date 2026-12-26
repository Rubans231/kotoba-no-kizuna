import * as THREE from 'three';
import { Many, placed } from './pieces';
import type { Materials, Pieces } from './pieces';

/**
 * A few people drawn from the walker's parts (walker_top, _arm, _leg, the
 * long hair), for those the street's townsfolk (people.ts) don't draw: who
 * drives a car and rides the bus, and who is inside a café or a shop. Placed
 * standing or sitting, in the world or in something that moves (a car's own
 * matrix). One draw per part, however many there are.
 */

export interface FigureLook {
  coat: string;
  hair: string;
  skin: string;
  trousers: string;
  longHair?: boolean;
  /** 1 is a grown-up's height. */
  size: number;
}

export interface FigurePose {
  sitting?: boolean;
  /** Swung forward about the shoulder: 0 hangs down, -1.2 reaches ahead (a steering wheel), -2.5 raises to the mouth. */
  left?: number;
  right?: number;
  /** The right arm bent (a cup to the mouth, a phone). */
  rightShort?: boolean;
  /** Walking: the stride, -1 to 1. */
  stride?: number;
  /** Bent forward at the hips. */
  lean?: number;
}

const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

export class Figures {
  private readonly tops: Many;
  private readonly arms: Many;
  private readonly legs: Many | null;
  /** Sitting, a leg is drawn in two: the thigh forward, the shin down from the knee. */
  private readonly shins: Many | null;
  private readonly hair: Many;
  private readonly local = new THREE.Matrix4();
  private readonly world = new THREE.Matrix4();
  private readonly colour = new THREE.Color();
  readonly count: number;

  /** `legs`: false where they never show (in a car). */
  constructor(scene: THREE.Scene | THREE.Object3D, pieces: Pieces, materials: Materials, count: number, options: { legs?: boolean; shadow?: boolean } = {}) {
    const { legs = true, shadow = false } = options;
    const make = (piece: string, many: number) => new Many(scene as THREE.Scene, pieces, materials, piece, many, { moving: true, shadow });
    this.count = count;
    this.tops = make('walker_top', count);
    this.arms = make('walker_arm', count * 2);
    this.legs = legs ? make('walker_leg', count * 2) : null;
    this.shins = legs ? make('walker_leg', count * 2) : null;
    this.hair = make('walker_hair_long', count);
    for (let i = 0; i < count; i++) this.hide(i);
  }

  paint(i: number, look: FigureLook): void {
    const { colour } = this;
    this.tops.colour(i, colour.set(look.coat), 'cloth');
    this.tops.colour(i, colour.set(look.hair), 'walkerhair');
    this.tops.colour(i, colour.set(look.skin), 'skin');
    this.hair.colour(i, colour.set(look.hair));
    for (const k of [0, 1]) {
      this.arms.colour(i * 2 + k, colour.set(look.coat), 'cloth');
      this.arms.colour(i * 2 + k, colour.set(look.skin), 'skin');
      this.legs?.colour(i * 2 + k, colour.set(look.trousers));
      this.shins?.colour(i * 2 + k, colour.set(look.trousers));
    }
  }

  hide(i: number): void {
    this.tops.set(i, hidden);
    this.hair.set(i, hidden);
    for (const k of [0, 1]) {
      this.arms.set(i * 2 + k, hidden);
      this.legs?.set(i * 2 + k, hidden);
      this.shins?.set(i * 2 + k, hidden);
    }
  }

  /**
   * One of them, where their feet would be standing (x, y, z), turned `turn`;
   * sitting, y is where the seat is: the hips rest on it. `parent`: in what
   * moves (a car), these are its own coordinates.
   */
  place(i: number, parent: THREE.Matrix4 | null, x: number, y: number, z: number, turn: number, look: FigureLook, pose: FigurePose = {}): void {
    const s = look.size;
    const { sitting = false, stride = 0, lean = 0 } = pose;
    const ground = sitting ? y - 0.91 * s + 0.08 : y + Math.abs(stride) * 0.03;
    const put = (many: Many, k: number, m: THREE.Matrix4) => many.set(k, parent ? this.world.multiplyMatrices(parent, m) : m);
    const hip = 0.91 * s;
    const back = hip * Math.sin(lean);
    put(this.tops, i, placed(this.local, x - Math.sin(turn) * back, ground + hip * (1 - Math.cos(lean)), z - Math.cos(turn) * back, turn, s, lean));
    put(this.hair, i, look.longHair ? this.local : hidden);
    const up = hip + Math.cos(lean) * 0.42 * s;
    const fwd = Math.sin(lean) * 0.42 * s;
    const swing = stride * 0.35;
    const arms: [number, number, number, boolean][] = [
      [0, 1, pose.left ?? (sitting ? -0.5 : -swing), false],
      [1, -1, pose.right ?? (sitting ? -0.5 : swing), pose.rightShort ?? false],
    ];
    for (const [k, side, a, short] of arms) {
      const cx = Math.cos(turn) * side;
      const sx = -Math.sin(turn) * side;
      put(this.arms, i * 2 + k, placed(this.local, x + cx * 0.215 * s + Math.sin(turn) * fwd, ground + up, z + sx * 0.215 * s + Math.cos(turn) * fwd, turn, short ? [s, s * 0.55, s] : s, a));
    }
    if (!this.legs || !this.shins) return;
    const legSwing = stride * 0.45;
    const thigh = 0.45 * s;
    for (const [k, side] of [[0, 1], [1, -1]] as const) {
      const cx = Math.cos(turn) * side;
      const sx = -Math.sin(turn) * side;
      const hx = x + cx * 0.08 * s;
      const hz = z + sx * 0.08 * s;
      if (!sitting) {
        put(this.legs, i * 2 + k, placed(this.local, hx, ground + hip, hz, turn, s, legSwing * side));
        this.shins.set(i * 2 + k, hidden);
        continue;
      }
      // The thigh along the seat, the shin down to the floor.
      put(this.legs, i * 2 + k, placed(this.local, hx, ground + hip, hz, turn, [s, s * 0.52, s], -Math.PI / 2));
      put(this.shins, i * 2 + k, placed(this.local, hx + Math.sin(turn) * thigh, ground + hip, hz + Math.cos(turn) * thigh, turn, [s, s * 0.56, s], 0.05));
    }
  }

  /** Drawn at all, or not (no draws while none are there). */
  show(on: boolean): void {
    for (const many of [this.tops, this.arms, this.legs, this.shins, this.hair]) many?.show(on);
  }

  done(): void {
    this.tops.done();
    this.arms.done();
    this.legs?.done();
    this.shins?.done();
    this.hair.done();
  }
}
