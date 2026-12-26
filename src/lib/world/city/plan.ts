import { pickWeighted, random } from '../random';
import { STYLES } from './styles';
import type { Body, Facade, Landmark, StyleId } from './styles';

/**
 * A city from a seed: blocks between streets, a river with bridges, towers
 * rising to the middle, a square with a landmark for each topic of the
 * subject, bridges in the air between towers, and an elevated railway. Pure
 * and deterministic, like the countryside (../generate.ts); the scene
 * (src/features/world/city/) only draws what this says.
 *
 * Metres, x east and z south. Fronts face +z (turn 0).
 */

export const BLOCKS = 7;
export const PITCH = 78;
export const ROAD = 16;
/** The side of a block, pavement included. */
export const BLOCK = PITCH - ROAD;
export const KERB = 0.16;
const PAVEMENT = 5;
export const SIZE = BLOCKS * PITCH + ROAD;
/** The middle of each street, the same both ways. */
export const STREETS = Array.from({ length: BLOCKS + 1 }, (_, i) => (i - BLOCKS / 2) * PITCH);
/** The river takes the place of this row of blocks; its embankments are walked. */
export const RIVER_ROW = 2;
export const RIVER = { from: RIVER_ROW * PITCH - BLOCK / 2 + PAVEMENT, to: RIVER_ROW * PITCH + BLOCK / 2 - PAVEMENT };
/** The railway's loop runs over these streets. */
export const RAIL = { half: PITCH * 1.5, height: 13, corner: 14 };
const MAX_DISTRICTS = 8;
const MIN_DISTRICTS = 4;

export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  body: Body;
  facade: Facade;
  colour: string;
  accent: string;
  top: 'crown_spire' | 'crown_halo' | 'roof_units' | 'roof_garden' | 'roof_pad' | null;
  seed: number;
}

export interface Prop {
  piece: string;
  x: number;
  y: number;
  z: number;
  turn: number;
  scale: number;
  /** The colour of what can be coloured of it (a tree's canopy). */
  colour?: string;
}

export interface Sign {
  x: number;
  y: number;
  z: number;
  turn: number;
  w: number;
  h: number;
  /** Which of the words, or with `topic` which of the topics. */
  word: number;
  topic: boolean;
  colour: string;
}

export interface District {
  name: string;
  x: number;
  z: number;
  landmark: Landmark | null;
  /** Where someone stands to be talked to, and where the map takes you. */
  spot: { x: number; z: number };
  arrive: { x: number; z: number };
  accent: string;
}

/** A box nobody walks through, or a round thing. */
export type Solid = { x: number; z: number; hw: number; hd: number; h: number } | { x: number; z: number; r: number; h: number };

export interface Skybridge {
  x: number;
  y: number;
  z: number;
  length: number;
  alongX: boolean;
}

export interface Block {
  x: number;
  z: number;
  park: boolean;
}

export interface CityPlan {
  seed: number;
  style: StyleId;
  /** 1, or more for the stress test: also of the traffic and the crowd. */
  density: number;
  blocks: Block[];
  buildings: Building[];
  props: Prop[];
  signs: Sign[];
  bridges: Skybridge[];
  districts: District[];
  solids: Solid[];
  /** The skyline beyond the edge: seen, never reached. */
  skyline: Building[];
  spawn: { x: number; z: number };
}

export interface CityOptions {
  seed: number;
  style: StyleId;
  /** The subject's topics. */
  names: string[];
  /** The subject itself: the middle's name. */
  title: string;
  density?: number;
}

export function generateCity({ seed, style: styleId, names, title, density = 1 }: CityOptions): CityPlan {
  const style = STYLES[styleId];
  const next = random(seed);
  const one = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
  const between = ([a, b]: readonly [number, number]) => a + next() * (b - a);
  const plan: CityPlan = { seed, style: styleId, density, blocks: [], buildings: [], props: [], signs: [], bridges: [], districts: [], solids: [], skyline: [], spawn: { x: 0, z: 20 } };

  const put = (piece: string, x: number, z: number, turn = 0, options: { y?: number; scale?: number; solid?: number; colour?: string } = {}) => {
    const { y = KERB, scale = 1, solid = 0, colour } = options;
    plan.props.push({ piece, x, y, z, turn, scale, colour });
    if (solid) plan.solids.push({ x, z, r: solid * scale, h: 0 });
  };
  const tree = (x: number, z: number) => put(style.tree, x, z, next() * 6.28, { scale: 0.85 + next() * 0.4, solid: 0.75, colour: one(style.canopy) });

  const build = (x: number, z: number, w: number, d: number, tall: boolean, body = tall ? one(style.bodies) : one(['body_box', 'body_box', 'body_chamfer'] as const), height?: number): Building => {
    const facade = tall && next() < 0.5 ? 'glass' : one(style.facades);
    const h = height ?? between(tall ? style.high : style.low) * (tall ? Math.max(0.55, 1.15 - Math.hypot(x, z) / SIZE) : 1);
    const top = tall
      ? pickWeighted([
          { item: 'crown_spire' as const, weight: 3 },
          { item: 'crown_halo' as const, weight: 2 },
          { item: 'roof_pad' as const, weight: body === 'body_box' ? 3 : 0 },
          { item: 'roof_units' as const, weight: 1 },
        ], next)
      : next() < 0.15 + style.green * 2 ? 'roof_garden' : 'roof_units';
    const building: Building = { x, z, w, d, h, body, facade, top, colour: one(facade === 'glass' ? style.glass : style.walls), accent: one(style.accents), seed: next() };
    plan.buildings.push(building);
    plan.solids.push({ x, z, hw: w / 2, hd: d / 2, h });
    if (!tall) sign(building);
    return building;
  };

  /** Signs on the walls that face a street: away from the middle of the block. */
  const sign = (b: Building) => {
    const cx = Math.round(b.x / PITCH) * PITCH;
    const cz = Math.round(b.z / PITCH) * PITCH;
    const sides: [number, number][] = [];
    if (Math.abs(b.x - cx) > 4) sides.push([Math.sign(b.x - cx), 0]);
    if (Math.abs(b.z - cz) > 4) sides.push([0, Math.sign(b.z - cz)]);
    for (const [sx, sz] of sides) {
      if (next() > style.signs * Math.min(1, density)) continue;
      const face = sx ? b.w / 2 : b.d / 2;
      const along = sx ? b.d : b.w;
      const upright = styleId === 'neon' && next() < 0.55;
      const big = !upright && next() < 0.28;
      const w = upright ? 1.7 : big ? along * 0.7 : Math.min(7, along * 0.6);
      const h = upright ? 7 : big ? w * 0.5 : 1.6;
      const y = Math.min(b.h - h / 2 - 0.5, upright ? 8.5 : big ? 12 + w / 4 : 4.6);
      const off = upright ? (next() < 0.5 ? -1 : 1) * along * 0.36 : 0;
      plan.signs.push({ x: b.x + sx * (face + 0.22) + (sx ? 0 : off), y, z: b.z + sz * (face + 0.22) + (sz ? 0 : off), turn: Math.atan2(sx, sz), w, h, word: Math.floor(next() * 100), topic: big && names.length > 0, colour: one(style.accents) });
    }
  };

  // --- Which blocks are the districts: spread out, none in the river or the middle. ---
  const half = (BLOCKS - 1) / 2;
  const cells: { i: number; j: number }[] = [];
  for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) if (j !== RIVER_ROW && !(i === 0 && Math.abs(j) <= 1)) cells.push({ i, j });
  const count = Math.max(MIN_DISTRICTS, Math.min(MAX_DISTRICTS, names.length));
  const chosen: { i: number; j: number }[] = [];
  for (let k = 0; k < count; k++) {
    let best = cells[0];
    let bestScore = -Infinity;
    for (const cell of cells) {
      if (chosen.includes(cell)) continue;
      const apart = Math.min(Math.hypot(cell.i, cell.j), ...chosen.map((c) => Math.hypot(c.i - cell.i, c.j - cell.j)));
      const score = Math.min(apart, 2.3) + next() * 0.9;
      if (score > bestScore) [best, bestScore] = [cell, score];
    }
    chosen.push(best);
  }

  plan.districts.push({ name: title, x: 0, z: 0, landmark: null, spot: { x: 4, z: 16 }, arrive: { ...plan.spawn }, accent: style.accents[0] });

  // --- Block by block. ---
  // By topic, whatever order their blocks come in.
  const districts: District[] = [];
  const edge = BLOCK / 2;
  const inner = edge - PAVEMENT;
  for (let j = -half; j <= half; j++) {
    if (j === RIVER_ROW) continue;
    for (let i = -half; i <= half; i++) {
      const x = i * PITCH;
      const z = j * PITCH;
      const middle = i === 0 && j === 0;
      const district = chosen.findIndex((c) => c.i === i && c.j === j);
      const open = middle || district >= 0;
      const park = !open && next() < style.green;
      plan.blocks.push({ x, z, park });

      // The street's furniture, round every block.
      for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        for (let along = -edge + 7; along <= edge - 7; along += 8) {
          const px = x + sx * (edge - 1.3) + sz * along;
          const pz = z + sz * (edge - 1.3) + sx * along;
          const k = Math.round((along + edge - 7) / 8);
          if (k % 3 === 0) put('street_lamp', px, pz, Math.atan2(sx, sz), { solid: 0.25 });
          else if (k % 3 === 1) tree(px, pz);
          else {
            const what = next() / Math.max(0.5, density);
            const inward = Math.atan2(-sx, -sz);
            if (what < 0.28) put('bench', px, pz, inward, { solid: 0.55 });
            else if (what < 0.4) put('vending', px, pz, inward, { solid: 0.55 });
            else if (what < 0.46) put('shelter', px, pz, inward, { solid: 0.8 });
          }
        }
        put('traffic_light', x + sx * (edge - 0.7) + sz * (edge - 0.7), z + sz * (edge - 0.7) - sx * (edge - 0.7), Math.atan2(sx, sz), { solid: 0.25 });
      }

      if (middle) {
        // The square: the tower at the back, you in front of it.
        const tower = build(x, z - 12, 23, 23, true, style.centre.body, style.centre.height);
        tower.top = 'crown_halo';
        tower.facade = 'glass';
        tower.colour = style.glass[0];
        // With the lit ribs.
        tower.seed = 0.95;
        put('fountain', x, z + 11, 0, { solid: 4.7 });
        for (const s of [-1, 1]) {
          put('kiosk', x + 19 * s, z + 4, (-Math.PI / 2) * s, { solid: 1.7 });
          for (const dz of [14, 21]) tree(x + 14 * s, z + dz);
          put('bench', x + 8 * s, z + 11, (-Math.PI / 2) * s, { solid: 0.55 });
        }
      } else if (district >= 0) {
        const landmark = style.landmarks[district % style.landmarks.length];
        const at = { x, z: z - 8 };
        put(landmark, at.x, at.z, 0);
        if (landmark === 'landmark_gate') {
          for (const s of [-1, 1]) plan.solids.push({ x: at.x + 5 * s, z: at.z, r: 0.75, h: 12 });
          build(x - 16, z - 17, 13, 15, false);
          build(x + 16, z - 17, 13, 15, false);
        } else if (landmark === 'landmark_arch') {
          for (const s of [-1, 1]) plan.solids.push({ x: at.x + 14 * s, z: at.z, hw: 4, hd: 7, h: 61 });
        } else if (landmark === 'landmark_clock') {
          plan.solids.push({ x: at.x, z: at.z, hw: 4.7, hd: 4.7, h: 48 });
        } else {
          plan.solids.push({ x: at.x, z: at.z, r: landmark === 'landmark_needle' ? 3.4 : 2, h: 16 });
          const legs = landmark === 'landmark_needle' ? 3 : 6;
          for (let k = 0; k < legs; k++) {
            const a = (k / legs) * Math.PI * 2;
            const reach = landmark === 'landmark_needle' ? 12 : 13;
            // Blender's y is the game's -z.
            plan.solids.push({ x: at.x + Math.cos(a) * reach, z: at.z - Math.sin(a) * reach, r: 1.4, h: 5 });
          }
        }
        for (const s of [-1, 1]) {
          tree(x + 21 * s, z + 12);
          tree(x + 21 * s, z + 20);
          put('bench', x + 12 * s, z + 17, Math.PI, { solid: 0.55 });
        }
        put('kiosk', x - 10, z + 21, Math.PI, { solid: 1.7 });
        plan.signs.push({ x: x + 12, y: 4, z: z + 22, turn: 0, w: 9, h: 2.6, word: district, topic: names.length > 0, colour: style.accents[district % style.accents.length] });
        districts[district] = { name: (names[district] ?? `District ${district + 1}`).slice(0, 48), x, z, landmark, spot: { x: x + 4, z: z + 14 }, arrive: { x, z: z + 19 }, accent: style.accents[district % style.accents.length] };
      } else if (park) {
        for (let k = 0; k < 16 * density; k++) {
          const px = x + (next() - 0.5) * inner * 2;
          const pz = z + (next() - 0.5) * inner * 2;
          if (Math.hypot(px - x, pz - z) > 7) tree(px, pz);
        }
        put('fountain', x, z, 0, { solid: 4.7 });
      } else {
        const towerish = next() < style.towers * Math.max(0.15, 1.2 - Math.hypot(i, j) / (half + 1));
        const whole = inner * 2;
        if (towerish && next() < 0.5) {
          const side = whole * (0.55 + next() * 0.15);
          build(x, z, side, side, true);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) tree(x + sx * (inner - 2.5), z + sz * (inner - 2.5));
        } else {
          // Four lots, two of them sometimes one long one.
          const gap = 3;
          const lot = (whole - gap) / 2;
          const joined = next() < 0.3;
          const tallLot = towerish ? Math.floor(next() * 4) : -1;
          let n = 0;
          for (const sz of [-1, 1]) {
            const oz = z + (sz * (lot + gap)) / 2;
            if (joined && sz === 1) {
              build(x, oz, whole, lot, false);
              continue;
            }
            for (const sx of [-1, 1]) {
              const ox = x + (sx * (lot + gap)) / 2;
              const tall = n++ === tallLot;
              if (!tall && density > 1 && next() < 0.7) {
                // The stress test: twice the houses where there was one.
                build(ox - lot / 4, oz, lot / 2 - 0.6, lot, false);
                build(ox + lot / 4, oz, lot / 2 - 0.6, lot, false);
              } else {
                build(ox, oz, tall ? lot * 0.92 : lot, tall ? lot * 0.92 : lot, tall);
              }
            }
          }
        }
      }
    }
  }

  plan.districts.push(...districts);

  // --- Bridges in the air, between towers that face each other. ---
  const tall = plan.buildings.filter((b) => b.h >= 55 && b.body !== 'body_twist' && b.body !== 'body_bulge' && (b.x !== 0 || b.z !== -12));
  for (let a = 0; a < tall.length; a++) {
    for (let b = a + 1; b < tall.length && plan.bridges.length < 14; b++) {
      const p = tall[a];
      const q = tall[b];
      const alongX = Math.abs(p.z - q.z) < 6;
      if (!alongX && Math.abs(p.x - q.x) >= 6) continue;
      const apart = alongX ? Math.abs(p.x - q.x) : Math.abs(p.z - q.z);
      if (apart > PITCH * 1.1) continue;
      plan.bridges.push({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, y: Math.min(p.h, q.h) * 0.38, length: apart - ((alongX ? p.w + q.w : p.d + q.d) / 2) * 0.8, alongX });
    }
  }

  // --- The skyline beyond, and out of reach. ---
  for (let k = 0; k < 260; k++) {
    const angle = next() * Math.PI * 2;
    const away = SIZE * 0.78 + next() * SIZE * 0.75;
    const side = 18 + next() * 26;
    plan.skyline.push({ x: Math.cos(angle) * away, z: Math.sin(angle) * away, w: side, d: side, h: 25 + next() * next() * 190, body: one(style.bodies), facade: one(style.facades), colour: one(style.walls), accent: one(style.accents), top: null, seed: next() });
  }
  return plan;
}

/** Where on the railway's loop a point is, `along` metres from its start; its turn faces the way it goes. Pure. */
export function railAt(along: number): { x: number; z: number; turn: number } {
  const { half, corner } = RAIL;
  const straight = (half - corner) * 2;
  const bend = (Math.PI / 2) * corner;
  const total = (straight + bend) * 4;
  let s = ((along % total) + total) % total;
  let side = 0;
  while (s >= straight + bend && side < 3) {
    s -= straight + bend;
    side++;
  }
  // One side (east along the north), then turned a quarter for each of the others.
  let x: number;
  let z: number;
  let turn: number;
  if (s < straight) {
    [x, z, turn] = [-half + corner + s, -half, Math.PI / 2];
  } else {
    const a = (s - straight) / corner;
    [x, z, turn] = [half - corner + Math.sin(a) * corner, -half + corner - Math.cos(a) * corner, Math.PI / 2 - a];
  }
  for (let k = 0; k < side; k++) [x, z, turn] = [-z, x, turn - Math.PI / 2];
  return { x, z, turn };
}

export const RAIL_LENGTH = ((RAIL.half - RAIL.corner) * 2 + (Math.PI / 2) * RAIL.corner) * 4;
