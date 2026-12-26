import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { KERB } from '../../../lib/world/city/plan';
import type { Person, Town } from '../../../lib/world/city/people/town';
import { Many, placed } from './pieces';
import type { Materials, Pieces } from './pieces';

/**
 * The townsfolk drawn: each one's body, clothes and hair in their colours,
 * moving as they do what they do (walking, waiting, sitting, on the phone,
 * carrying luggage, crouching to pick things up, sweeping), with what they
 * carry, their dogs, the parked cars and the shopping on the pavement. What
 * they do is the town's (src/lib/world/city/people/town.ts); this only draws.
 */

const ITEM_COLOURS = ['#d9323a', '#e8c27a', '#f4f4f0', '#f2e6cf', '#f39a2b', '#e0412f'];
const PARKED = ['#e9ecef', '#20242b', '#9aa3ab', '#b8333f', '#2f5fa8', '#3f8f86'];
const SPILLS = 24;

export interface Townsfolk {
  /** `player`: where they are, and whether they roll someone's suitcase. */
  update(t: number, dt: number, player: { x: number; y: number; z: number; turn: number; carrying: boolean }): void;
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
  const parcels = make('prop_parcel');
  const brooms = make('prop_broom');
  const phones = make('prop_phone', n, { shadow: false });
  const bags = make('prop_bag');
  const briefcases = make('prop_briefcase');
  const canes = make('prop_cane', n, { shadow: false });
  const suitcases = make('prop_suitcase', n + 1);
  const dogs = make('prop_dog');
  const items = make('prop_item', SPILLS, { shadow: false });
  const parkedList = [...town.cars.values()];
  const parked = make('car_sedan', parkedList.length);
  parkedList.forEach((_, i) => parked.colour(i, colour.set(PARKED[i % PARKED.length])));
  for (let k = 0; k < SPILLS; k++) items.colour(k, colour.set(ITEM_COLOURS[k % ITEM_COLOURS.length]));

  town.people.forEach(({ persona: { look } }, i) => {
    const coat = new THREE.Color(look.coat);
    tops.colour(i, coat, 'cloth');
    tops.colour(i, colour.set(look.hair), 'walkerhair');
    tops.colour(i, colour.set(look.skin), 'skin');
    hair.colour(i, colour.set(look.hair));
    skirts.colour(i, colour.set(look.trousers));
    caps.colour(i, colour.set(look.cap ?? '#000'));
    backpacks.colour(i, colour.set(look.trousers).offsetHSL(0.3, 0.2, 0.1));
    bags.colour(i, colour.set(ITEM_COLOURS[i % ITEM_COLOURS.length]).lerp(new THREE.Color('#f2ead8'), 0.6));
    suitcases.colour(i, colour.set(PARKED[(i * 7) % PARKED.length]));
    dogs.colour(i, colour.set(look.dog ?? '#000'));
    for (const k of [0, 1]) {
      arms.colour(i * 2 + k, coat, 'cloth');
      arms.colour(i * 2 + k, colour.set(look.skin), 'skin');
      legs.colour(i * 2 + k, colour.set(look.trousers));
    }
  });
  suitcases.colour(n, colour.set('#3f8f86'));

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const lens = stage.camera.position;
  const hand = new THREE.Vector3();
  // Each one's stride, moving with how fast they go.
  const gait = new Float32Array(n);
  const dogGait = new Float32Array(n);

  /** Where a hand is, for what they hold: swung `swing` about the shoulder. */
  const handAt = (p: Person, side: 1 | -1, swing: number, size: number, ground: number, out: THREE.Vector3) => {
    const [cx, sx] = [Math.cos(p.turn) * side, -Math.sin(p.turn) * side];
    const reach = 0.56 * size;
    return out.set(
      p.x + cx * 0.215 * size - Math.sin(p.turn) * Math.sin(swing) * reach,
      ground + 1.33 * size - Math.cos(swing) * reach,
      p.z + sx * 0.215 * size - Math.cos(p.turn) * Math.sin(swing) * reach,
    );
  };

  return {
    update(t, dt, player) {
      for (let i = 0; i < n; i++) {
        const p = town.people[i];
        const { look } = p.persona;
        const out = p.activity === 'inside' || p.activity === 'gone';
        // Nobody in front of the lens, and nobody who is in.
        const s = out || ((p.x - lens.x) ** 2 + (p.z - lens.z) ** 2 < 2.6 && lens.y < 3.5) ? 0 : look.size;
        if (s === 0) {
          for (const many of [tops, hair, skirts, caps, backpacks, parcels, brooms, phones, bags, briefcases, canes, suitcases, dogs]) many.set(i, hidden);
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
        const sitting = p.activity === 'sit';
        const crouching = p.activity === 'crouch' || p.activity === 'load';
        const onPhone = t < p.phoneUntil && !sitting;
        const sweeping = p.activity === 'sweep';
        const hunch = look.hunch + (p.activity === 'rest' ? 0.25 : 0) + (running ? 0.12 : 0) + (p.situation?.kind === 'luggage' && p.situation.help !== 'carrying' ? 0.08 : 0);
        // Sitting, down onto the seat; crouching, knees bent.
        const drop = sitting ? 0.42 * s : crouching ? 0.38 * s : 0;
        const ground = KERB + Math.abs(stride) * 0.03 * (running ? 3 : 1) - drop;
        tops.set(i, placed(matrix, p.x, ground, p.z, p.turn, s, hunch + (crouching ? 0.5 : 0)));
        hair.set(i, look.longHair ? matrix : hidden);
        caps.set(i, look.cap ? matrix : hidden);
        backpacks.set(i, p.persona.carried === 'backpack' ? matrix : hidden);
        parcels.set(i, p.persona.carried === 'parcel' && p.activity !== 'inside' ? matrix : hidden);
        skirts.set(i, look.skirt ? placed(matrix, p.x, ground, p.z, p.turn, s) : hidden);
        // Legs: swinging, or forward on a bench, or bent.
        const legSwing = sitting ? -1.45 : crouching ? -1.1 : stride * (running ? 0.8 : 0.45);
        for (const [k, mirrored] of [[0, 1], [1, -1]] as const) {
          const [cx, sx] = [Math.cos(p.turn) * mirrored, -Math.sin(p.turn) * mirrored];
          const swing = sitting || crouching ? legSwing : legSwing * mirrored;
          legs.set(i * 2 + k, placed(matrix, p.x + cx * 0.08 * s, ground + 0.91 * s, p.z + sx * 0.08 * s, p.turn, [s, crouching ? s * 0.75 : s, s], swing));
        }
        // Arms: the right one may hold a phone to the ear, a broom, the luggage.
        const armSwing = -stride * (running ? 0.9 : 0.35);
        const sweep = sweeping ? Math.sin(t * 3 + i) * 0.35 - 0.5 : 0;
        const rightArm = onPhone ? -2.6 : sweeping ? sweep : p.persona.carried === 'parcel' ? -1.2 : sitting ? -0.5 : armSwing;
        const leftArm = p.persona.carried === 'parcel' ? -1.2 : sweeping ? sweep * 0.8 : sitting ? -0.5 : crouching ? -0.9 : -armSwing;
        for (const [k, mirrored, swing] of [[0, 1, leftArm], [1, -1, rightArm]] as const) {
          const [cx, sx] = [Math.cos(p.turn) * mirrored, -Math.sin(p.turn) * mirrored];
          // On the phone: the forearm up to the ear, shorter.
          const bent = k === 1 && onPhone;
          arms.set(i * 2 + k, placed(matrix, p.x + cx * 0.215 * s, ground + 1.33 * s, p.z + sx * 0.215 * s, p.turn, bent ? [s, s * 0.55, s] : s, swing));
        }
        // What is in their hands.
        handAt(p, -1, onPhone ? -2.6 : rightArm, s * (onPhone ? 0.55 : 1), ground, hand);
        phones.set(i, onPhone ? placed(matrix, hand.x, hand.y + 0.1, hand.z, p.turn + Math.PI / 2, 1.1) : hidden);
        handAt(p, -1, rightArm, s, ground, hand);
        const holding = p.persona.carried;
        bags.set(i, holding === 'bag' && !onPhone ? placed(matrix, hand.x, hand.y, hand.z, p.turn, s) : hidden);
        briefcases.set(i, holding === 'briefcase' && !onPhone ? placed(matrix, hand.x, hand.y, hand.z, p.turn + Math.PI / 2, s) : hidden);
        canes.set(i, holding === 'cane' && !onPhone ? placed(matrix, hand.x, hand.y, hand.z, p.turn, s) : hidden);
        brooms.set(i, holding === 'broom' ? placed(matrix, p.x, ground, p.z, p.turn, s, sweeping ? sweep * 0.3 : 0) : hidden);
        // Luggage rolls behind them; one less if the player carries the other.
        if (holding === 'suitcase') {
          const lean = moving ? 0.45 : 0.05;
          const behind = moving ? 0.55 : 0.35;
          const sx = Math.cos(p.turn) * -0.3;
          const sz = -Math.sin(p.turn) * -0.3;
          suitcases.set(i, placed(matrix, p.x - Math.sin(p.turn) * behind + sx, KERB, p.z - Math.cos(p.turn) * behind + sz, p.turn, s, -lean));
        } else suitcases.set(i, hidden);
        // The dog: ahead and to the side, trotting.
        if (look.dog) {
          dogGait[i] += dt * (moving ? 9 : 0);
          const ahead = 1.1;
          const side = 0.55;
          const bob = moving ? Math.abs(Math.sin(dogGait[i])) * 0.05 : 0;
          const sniff = moving ? 0 : Math.sin(t * 0.8 + i) * 0.6;
          dogs.set(i, placed(matrix, p.x + Math.sin(p.turn) * ahead + Math.cos(p.turn) * side, KERB + bob, p.z + Math.cos(p.turn) * ahead - Math.sin(p.turn) * side, p.turn + sniff, 0.9));
        } else dogs.set(i, hidden);
      }
      // The player's suitcase, if they carry one: rolled behind, on their right.
      if (player.carrying) {
        const sx = Math.cos(player.turn) * -0.32;
        const sz = -Math.sin(player.turn) * -0.32;
        suitcases.set(n, placed(matrix, player.x - Math.sin(player.turn) * 0.5 + sx, player.y, player.z - Math.cos(player.turn) * 0.5 + sz, player.turn, 1, -0.4));
      } else suitcases.set(n, hidden);
      for (const many of [tops, legs, arms, hair, skirts, caps, backpacks, parcels, brooms, phones, bags, briefcases, canes, suitcases, dogs]) many.done();

      // Dropped shopping.
      let k = 0;
      for (const p of town.people) {
        const s = p.situation;
        if (s?.kind !== 'spill') continue;
        for (const it of s.items) {
          if (k >= SPILLS) break;
          items.set(k, placed(matrix, it.x, KERB, it.z, it.item * 1.3, 1));
          items.colour(k, colour.set(ITEM_COLOURS[it.item % ITEM_COLOURS.length]));
          k++;
        }
      }
      for (; k < SPILLS; k++) items.set(k, hidden);
      items.done();

      // Parked cars: one drives off with its owner in it.
      parkedList.forEach((car, i) => {
        const c = car.place.car!;
        if (car.away && (car.leaving === null || car.leaving > 14)) return parked.set(i, hidden);
        const gone = car.leaving ?? 0;
        const along = gone > 0 ? 0.5 * 2.5 * gone * gone : 0;
        parked.set(i, placed(matrix, c.x + Math.sin(c.turn) * along, 0, c.z + Math.cos(c.turn) * along, c.turn));
      });
      parked.done();
    },
  };
}
