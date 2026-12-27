import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { KERB } from '../../../lib/world/city/plan';
import type { Thing, ThingKind } from '../../../lib/world/city/people/things';
import type { Person, Town } from '../../../lib/world/city/people/town';
import { groundAt } from '../../../lib/world/city/walk';
import { drivingOff } from '../../../lib/world/city/traffic';
import { Many, placed } from './pieces';
import type { Materials, Pieces } from './pieces';

/**
 * The townsfolk and their things, drawn: each one's body, clothes and hair
 * in their colours, moving as they do (walking, waiting, sitting, crouching
 * to pick something up, resting under a load, drinking, sweeping, talking
 * with their hands), their habits (a look at the phone, the watch, a
 * stretch, a yawn, a wave), what they hold (a suitcase rolled behind, a
 * parcel at the chest, a bag, a drink) and whatever lies where it fell. What
 * they do is the town's (src/lib/world/city/people/town.ts); this only draws.
 */

const PAINT = ['#e9ecef', '#20242b', '#9aa3ab', '#b8333f', '#2f5fa8', '#3f8f86', '#e3b04b', '#7a4fa0'];
const FOOD = ['#d9323a', '#e8c27a', '#f4f4f0', '#f2e6cf', '#f39a2b', '#e0412f'];
const FLOWERS = ['#f06292', '#ffd54f', '#ba68c8', '#ff8a65'];

/** How each kind of thing is drawn: the piece, how many at most, how it lies on the ground. */
const DRAWN: Partial<Record<ThingKind, { piece: string; most: number; lift: number; lying?: number }>> = {
  suitcase: { piece: 'prop_suitcase', most: 120, lift: 0 },
  bag: { piece: 'prop_bag', most: 200, lift: 0.82 },
  parcel: { piece: 'prop_parcel', most: 80, lift: -0.98 },
  can: { piece: 'prop_can', most: 160, lift: 0.04, lying: Math.PI / 2 },
  empty: { piece: 'prop_can', most: 160, lift: 0.04, lying: Math.PI / 2 },
  food: { piece: 'prop_item', most: 300, lift: 0 },
  wrapper: { piece: 'prop_wrapper', most: 160, lift: 0 },
  newspaper: { piece: 'prop_newspaper', most: 60, lift: 0.02, lying: -Math.PI / 2 },
  flowers: { piece: 'prop_flowers', most: 40, lift: 0.05, lying: Math.PI / 2 },
  ball: { piece: 'prop_ball', most: 60, lift: 0 },
};

export interface Townsfolk {
  update(t: number, dt: number, player: { x: number; y: number; z: number; turn: number; holding: number | null; hand: THREE.Vector3 }): void;
}

export function addTownsfolk(stage: Stage, town: Town, pieces: Pieces, materials: Materials): Townsfolk {
  const { scene } = stage;
  const n = town.people.length;
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const make = (piece: string, many = n, options: { shadow?: boolean } = {}) => new Many(scene, pieces, materials, piece, many, { moving: true, ...options });
  const tops = make('walker_top');
  const legs = make('walker_leg', n * 2);
  const arms = make('walker_arm', n * 2);
  const hair = make('walker_hair_long');
  const skirts = make('walker_skirt');
  const caps = make('prop_cap', n, { shadow: false });
  const backpacks = make('prop_backpack');
  const brooms = make('prop_broom');
  const phones = make('prop_phone', n, { shadow: false });
  const briefcases = make('prop_briefcase');
  const canes = make('prop_cane', n, { shadow: false });
  const dogs = make('prop_dog');
  // Things: one set of each kind, for wherever they are (held or lying).
  const drawn = new Map<ThingKind, { many: Many; used: number; most: number }>();
  const byPiece = new Map<string, { many: Many; used: number; most: number }>();
  for (const [kind, d] of Object.entries(DRAWN) as [ThingKind, NonNullable<(typeof DRAWN)[ThingKind]>][]) {
    let slot = byPiece.get(d.piece);
    if (!slot) {
      const most = Object.values(DRAWN).filter((x) => x?.piece === d.piece).reduce((s, x) => s + (x?.most ?? 0), 0);
      slot = { many: make(d.piece, most, { shadow: d.piece === 'prop_suitcase' }), used: 0, most };
      byPiece.set(d.piece, slot);
    }
    drawn.set(kind, slot);
  }
  // What stands: bins, parked cars.
  const bins = town.things.all.filter((t) => t.kind === 'bin');
  const binMeshes = new Many(scene, pieces, materials, 'prop_bin', bins.length);
  bins.forEach((b, i) => binMeshes.set(i, placed(matrix, b.x, KERB, b.z, b.turn)));
  binMeshes.done();
  const cars = town.things.all.filter((t) => t.kind === 'car');
  const parked = make('car_sedan', cars.length);
  cars.forEach((_, i) => parked.colour(i, colour.set(PAINT[i % PAINT.length])));

  town.people.forEach(({ persona: { look } }, i) => {
    const coat = new THREE.Color(look.coat);
    tops.colour(i, coat, 'cloth');
    tops.colour(i, colour.set(look.hair), 'walkerhair');
    tops.colour(i, colour.set(look.skin), 'skin');
    hair.colour(i, colour.set(look.hair));
    skirts.colour(i, colour.set(look.trousers));
    caps.colour(i, colour.set(look.cap ?? '#000'));
    backpacks.colour(i, colour.set(look.trousers).offsetHSL(0.3, 0.2, 0.1));
    dogs.colour(i, colour.set(look.dog ?? '#000'));
    for (const k of [0, 1]) {
      arms.colour(i * 2 + k, coat, 'cloth');
      arms.colour(i * 2 + k, colour.set(look.skin), 'skin');
      legs.colour(i * 2 + k, colour.set(look.trousers));
    }
  });

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const lens = stage.camera.position;
  const hand = new THREE.Vector3();
  const gait = new Float32Array(n);
  const dogGait = new Float32Array(n);

  /** Where a hand is: swung `swing` about the shoulder, arm `length` long. `lean`: the body bent forward at the hips. */
  const handAt = (x: number, z: number, turn: number, side: 1 | -1, swing: number, size: number, ground: number, length = 0.56, lean = 0) => {
    const [cx, sx] = [Math.cos(turn) * side, -Math.sin(turn) * side];
    const reach = length * size;
    const { up, fwd } = shoulder(size, lean);
    return hand.set(
      x + cx * 0.215 * size + Math.sin(turn) * fwd - Math.sin(turn) * Math.sin(swing) * reach,
      ground + up - Math.cos(swing) * reach,
      z + sx * 0.215 * size + Math.cos(turn) * fwd - Math.cos(turn) * Math.sin(swing) * reach,
    );
  };
  /** The shoulders of someone bent `lean` forward at the hips: how high, how far forward. */
  const shoulder = (size: number, lean: number) => {
    const hip = 0.91 * size;
    const above = 0.42 * size;
    return { up: hip + Math.cos(lean) * above, fwd: Math.sin(lean) * above };
  };

  /** Draws a thing: in a hand, rolled behind, at the chest, or lying where it is. */
  const drawThing = (thing: Thing, at: 'ground' | { x: number; z: number; turn: number; ground: number; size: number; side: 1 | -1; swing: number; moving: boolean; drinking?: boolean; lean?: number; hand?: THREE.Vector3 }) => {
    const d = DRAWN[thing.kind];
    const slot = drawn.get(thing.kind);
    if (!d || !slot || slot.used >= slot.most) return;
    const k = slot.used++;
    const paint = thing.kind === 'food' ? FOOD[thing.variant % FOOD.length] : thing.kind === 'flowers' ? FLOWERS[thing.variant % FLOWERS.length] : thing.kind === 'empty' ? '#b9bec4' : PAINT[(thing.variant * 7 + 3) % PAINT.length];
    slot.many.colour(k, colour.set(paint));
    if (at === 'ground') {
      const y = Math.max(thing.y, groundAt(thing.x, thing.z));
      if (thing.kind === 'parcel') slot.many.set(k, placed(matrix, thing.x - Math.sin(thing.turn) * 0.34, y + d.lift, thing.z - Math.cos(thing.turn) * 0.34, thing.turn));
      else slot.many.set(k, placed(matrix, thing.x, y + d.lift, thing.z, thing.turn, 1, d.lying ?? 0));
      return;
    }
    const { x, z, turn, ground, size, side, swing, moving } = at;
    if (thing.kind === 'suitcase') {
      // Rolled behind on their side when walking, stood beside when not.
      const [cx, sx] = [Math.cos(turn) * side * 0.3, -Math.sin(turn) * side * 0.3];
      const behind = moving ? 0.55 : 0.1;
      slot.many.set(k, placed(matrix, x - Math.sin(turn) * behind + cx, KERB, z - Math.cos(turn) * behind + sx, turn, size, moving ? -0.45 : 0));
      return;
    }
    if (thing.kind === 'parcel') {
      slot.many.set(k, placed(matrix, x, ground, z, turn, size));
      return;
    }
    const h = at.hand ?? handAt(x, z, turn, side, swing, size, ground, at.drinking ? 0.31 : 0.56, at.lean ?? 0);
    slot.many.set(k, placed(matrix, h.x, h.y + (at.drinking ? 0.12 : 0), h.z, turn, size));
  };

  return {
    update(t, dt, player) {
      for (const slot of byPiece.values()) slot.used = 0;
      const held = new Set<number>();
      for (let i = 0; i < n; i++) {
        const p: Person = town.people[i];
        const { look } = p.persona;
        const s = p.pose === 'hidden' || ((p.x - lens.x) ** 2 + (p.z - lens.z) ** 2 < 2.6 && lens.y < 3.5) ? 0 : look.size;
        for (const thingId of p.hands) held.add(thingId);
        if (s === 0) {
          for (const many of [tops, hair, skirts, caps, backpacks, brooms, phones, briefcases, canes, dogs]) many.set(i, hidden);
          for (const k of [0, 1]) {
            legs.set(i * 2 + k, hidden);
            arms.set(i * 2 + k, hidden);
          }
          continue;
        }
        const moving = p.speed > 0.15;
        gait[i] += dt * (moving ? 2.3 + p.speed * 2.2 : 0);
        const stride = moving ? Math.sin(gait[i] + p.persona.seed * 6) * Math.min(1, p.speed / 1.2) : 0;
        const running = p.speed > 2.4;
        const pose = p.pose;
        const sitting = pose === 'sit';
        const crouching = pose === 'crouch';
        const things = p.hands.map((id) => town.things.all[id]);
        const parcel = things.some((th) => th.kind === 'parcel');
        const gesture = p.gesture ?? (t < p.phoneUntil ? 'phone' : null);
        const hunch = look.hunch + (pose === 'rest' ? 0.3 : 0) + (running ? 0.12 : 0) + (moving && town.strain(i) > 1 ? 0.1 : 0);
        const lying = pose === 'down';
        const drop = sitting ? 0.42 * s : crouching ? 0.38 * s : lying ? 0.82 * s : 0;
        const ground = groundAt(p.x, p.z) + Math.abs(stride) * 0.03 * (running ? 3 : 1) - drop;
        // A look about: the body turns a little, to and fro.
        const turn = p.turn + (gesture === 'lookAround' ? Math.sin(t * 1.6 + i) * 0.6 : 0);
        // Bent forward at the hips (not tipped over at the feet): the arms go with the shoulders.
        // Knocked down: flat on their back.
        const lean = lying ? -1.5 : hunch + (crouching ? 0.5 : 0);
        const hip = 0.91 * s;
        const bentBack = hip * Math.sin(lean);
        tops.set(i, placed(matrix, p.x - Math.sin(turn) * bentBack, ground + hip * (1 - Math.cos(lean)), p.z - Math.cos(turn) * bentBack, turn, s, lean));
        const sh = shoulder(s, lean);
        hair.set(i, look.longHair ? matrix : hidden);
        caps.set(i, look.cap ? matrix : hidden);
        backpacks.set(i, p.persona.carried === 'backpack' ? matrix : hidden);
        skirts.set(i, look.skirt ? placed(matrix, p.x, ground, p.z, turn, s) : hidden);
        const legSwing = sitting || lying ? -1.45 : crouching ? -1.1 : stride * (running ? 0.8 : 0.45);
        for (const [k, mirrored] of [[0, 1], [1, -1]] as const) {
          const [cx, sx] = [Math.cos(turn) * mirrored, -Math.sin(turn) * mirrored];
          legs.set(i * 2 + k, placed(matrix, p.x + cx * 0.08 * s, ground + 0.91 * s, p.z + sx * 0.08 * s, turn, [s, crouching ? s * 0.75 : s, s], sitting || crouching || lying ? legSwing : legSwing * mirrored));
        }
        // Arms: swinging, or busy.
        const swingArm = -stride * (running ? 0.9 : 0.35);
        const talking = pose === 'talk' ? Math.sin(t * 3.1 + i) * 0.25 - 0.35 : 0;
        const sweep = pose === 'sweep' ? Math.sin(t * 3 + i) * 0.35 - 0.5 : 0;
        let right = sitting ? -0.5 : crouching ? -0.9 : pose === 'rest' ? -0.5 : swingArm + talking;
        let left = sitting ? -0.5 : crouching ? -0.9 : pose === 'rest' ? -0.5 : -swingArm + talking * 0.6;
        let rightShort = false;
        if (pose === 'sweep') right = left = sweep;
        if (parcel) right = left = -1.2;
        if (pose === 'drink') [right, rightShort] = [-2.5, true];
        // A punch: the right arm straight out.
        if (t < p.punchUntil) right = -1.55;
        // On the ground: arms along their sides.
        if (lying) right = left = 1.45;
        if (gesture === 'phone' || gesture === 'yawn') [right, rightShort] = [-2.6, true];
        if (gesture === 'watch') left = -1.5;
        if (gesture === 'stretch') right = left = -3;
        if (gesture === 'wave') right = -2.9 + Math.sin(t * 9) * 0.25;
        const reading = things.some((th) => th.kind === 'newspaper') && (sitting || pose === 'stand');
        if (reading) right = left = -1.1;
        for (const [k, mirrored, swing, short] of [[0, 1, left, false], [1, -1, right, rightShort]] as const) {
          const [cx, sx] = [Math.cos(turn) * mirrored, -Math.sin(turn) * mirrored];
          arms.set(i * 2 + k, placed(matrix, p.x + cx * 0.215 * s + Math.sin(turn) * sh.fwd, ground + sh.up, p.z + sx * 0.215 * s + Math.cos(turn) * sh.fwd, turn, short ? [s, s * 0.55, s] : s, swing));
        }
        // The phone at the ear.
        if (gesture === 'phone') {
          const h = handAt(p.x, p.z, turn, -1, -2.6, s, ground, 0.31, lean);
          phones.set(i, placed(matrix, h.x, h.y + 0.1, h.z, turn + Math.PI / 2, 1.1));
        } else phones.set(i, hidden);
        const holding = p.persona.carried;
        const free = (side: 0 | 1) => !things[side];
        const h = handAt(p.x, p.z, turn, -1, right, s, ground, 0.56, lean);
        briefcases.set(i, holding === 'briefcase' && free(0) && gesture !== 'phone' ? placed(matrix, h.x, h.y, h.z, turn + Math.PI / 2, s) : hidden);
        canes.set(i, holding === 'cane' && free(0) && gesture !== 'phone' ? placed(matrix, h.x, h.y, h.z, turn, s) : hidden);
        brooms.set(i, holding === 'broom' ? placed(matrix, p.x, ground, p.z, turn, s, pose === 'sweep' ? sweep * 0.3 : 0) : hidden);
        // What they hold: the first in the right hand, the second in the left.
        things.forEach((thing, k) => drawThing(thing, { x: p.x, z: p.z, turn, ground, size: s, side: k === 0 ? -1 : 1, swing: k === 0 ? right : left, moving, drinking: pose === 'drink' && k === 0, lean }));
        if (look.dog) {
          dogGait[i] += dt * (moving ? 9 : 0);
          const bob = moving ? Math.abs(Math.sin(dogGait[i])) * 0.05 : 0;
          const sniff = moving ? 0 : Math.sin(t * 0.8 + i) * 0.6;
          dogs.set(i, placed(matrix, p.x + Math.sin(p.turn) * 1.1 + Math.cos(p.turn) * 0.55, groundAt(p.x, p.z) + bob, p.z + Math.cos(p.turn) * 1.1 - Math.sin(p.turn) * 0.55, p.turn + sniff, 0.9));
        } else dogs.set(i, hidden);
      }
      // The player's.
      if (player.holding !== null) {
        held.add(player.holding);
        drawThing(town.things.all[player.holding], { x: player.x, z: player.z, turn: player.turn, ground: player.y, size: 1, side: -1, swing: -0.15, moving: false, hand: player.hand });
      }
      // Whatever lies about.
      for (const thing of town.things.portable) {
        if (thing.gone || thing.heldBy !== null || thing.inside !== null || held.has(thing.id)) continue;
        if ((thing.x - lens.x) ** 2 + (thing.z - lens.z) ** 2 > 80 * 80) continue;
        drawThing(thing, 'ground');
      }
      for (const slot of byPiece.values()) {
        for (let k = slot.used; k < slot.most; k++) slot.many.set(k, hidden);
        slot.many.done();
      }
      for (const many of [tops, legs, arms, hair, skirts, caps, backpacks, brooms, phones, briefcases, canes, dogs]) many.done();
      // Parked cars; one drives off with its owner.
      cars.forEach((car, i) => {
        const c = car as Thing & { leaving?: number };
        const at = drivingOff(car, c.leaving !== undefined ? t - c.leaving : 0);
        if (!at || (car.gone && c.leaving === undefined)) return parked.set(i, hidden);
        parked.set(i, placed(matrix, at.x, 0, at.z, at.turn));
      });
      parked.done();
    },
  };
}
