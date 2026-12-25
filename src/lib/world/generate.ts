import kit from '../../data/worldKit.json';
import { BIOMES } from './biomes';
import type { BiomeId } from './biomes';
import { fbm, ridged, simplex } from './noise';
import { random } from './random';

/**
 * A world from a seed: terrain, places (one per topic of the subject), roads
 * between them, the buildings of each place, and plants and rocks scattered
 * over the rest. Pure and deterministic: the same seed, biome and names give
 * the same world, so a world is kept as its seed. The 3D scene
 * (src/features/world/) only draws what this says.
 *
 * Coordinates: metres, x east and z south, y up; the world spans
 * -size/2..size/2 on x and z.
 */

export type Template = 'library' | 'village' | 'shrine' | 'tower' | 'camp';

export interface Placed {
  asset: string;
  x: number;
  y: number;
  z: number;
  /** Around y, radians. */
  rotation: number;
  scale: number;
}

export interface Region {
  name: string;
  template: Template;
  x: number;
  z: number;
  y: number;
  /** Kept clear of plants, and flattened. */
  radius: number;
  /** Where someone stands to be talked to. */
  spot: { x: number; z: number };
}

export interface WorldPlan {
  seed: number;
  biome: BiomeId;
  size: number;
  /** Squares per side of the heightfield: (segments + 1)² heights. */
  segments: number;
  /** Row by row (z), then x. */
  heights: Float32Array;
  /** How much each point is road, 0 to 1, for the ground's colour. */
  road: Float32Array;
  water: number;
  regions: Region[];
  roads: { x: number; z: number }[][];
  placed: Placed[];
  spawn: { x: number; z: number };
}

export interface WorldOptions {
  seed: number;
  biome: BiomeId;
  /** The places' names: the subject's topics. */
  names: string[];
  /** More plants than usual, to test how much the machine draws (the stress test). */
  density?: number;
  size?: number;
  segments?: number;
}

interface KitAsset {
  name: string;
  category: string;
  collide: boolean;
  radius: number;
  height: number;
}
const KIT = new Map((kit.assets as KitAsset[]).map((a) => [a.name, a]));
export const kitAsset = (name: string): KitAsset | undefined => KIT.get(name);

const MIN_REGIONS = 4;
const MAX_REGIONS = 8;
const REGION_RADIUS = 18;
const REGION_SPACING = 60;
const ROAD_WIDTH = 2.4;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The ground's height at a point: between the four heights around it. Pure. */
export function heightAt(plan: Pick<WorldPlan, 'heights' | 'size' | 'segments'>, x: number, z: number): number {
  const { size, segments, heights } = plan;
  const step = size / segments;
  const fx = Math.max(0, Math.min(segments - 1e-6, (x + size / 2) / step));
  const fz = Math.max(0, Math.min(segments - 1e-6, (z + size / 2) / step));
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tx = fx - i;
  const tz = fz - j;
  const row = segments + 1;
  const h00 = heights[j * row + i];
  const h10 = heights[j * row + i + 1];
  const h01 = heights[(j + 1) * row + i];
  const h11 = heights[(j + 1) * row + i + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

export function generateWorld({ seed, biome: biomeId, names, density = 1, size = 360, segments = 180 }: WorldOptions): WorldPlan {
  const biome = BIOMES[biomeId];
  const next = random(seed);
  const ground = simplex(seed);
  const hills = simplex(seed ^ 0x9e3779b9);
  const patches = simplex(seed ^ 0x85ebca6b);
  const { amplitude, mountains, island } = biome.terrain;
  const water = amplitude * biome.terrain.water;
  const row = segments + 1;
  const step = size / segments;
  const heights = new Float32Array(row * row);
  const road = new Float32Array(row * row);

  // --- Terrain: hills, mountains framing the edge, the sea for an island. ---
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const x = -size / 2 + i * step;
      const z = -size / 2 + j * step;
      const r = Math.hypot(x, z) / size;
      const base = fbm(ground, x * 0.006, z * 0.006, 5) * 0.5 + 0.5;
      const edge = smoothstep(0.28, 0.5, r);
      const peaks = ridged(hills, x * 0.005, z * 0.005, 4) * edge * mountains;
      const sea = island * smoothstep(0.3, 0.5, r);
      const centre = 1 - smoothstep(0, 0.3, r);
      heights[j * row + i] = amplitude * (base * 0.75 + peaks * 1.8 - sea * 1.1 + centre * 0.15);
    }
  }
  const plan: WorldPlan = { seed, biome: biomeId, size, segments, heights, road, water, regions: [], roads: [], placed: [], spawn: { x: 0, z: 0 } };
  const h = (x: number, z: number) => heightAt(plan, x, z);
  const slope = (x: number, z: number) => Math.hypot(h(x + 2, z) - h(x - 2, z), h(x, z + 2) - h(x, z - 2)) / 4;
  const isLand = (x: number, z: number) => h(x, z) > water + 1.5 && slope(x, z) < 0.35;

  // --- Places: the hub near the middle, the others spread over the land. ---
  const count = Math.max(MIN_REGIONS, Math.min(MAX_REGIONS, names.length + 1));
  const spots: { x: number; z: number }[] = [];
  for (let ring = 0; ring < 60 && spots.length === 0; ring++) {
    for (let k = 0; k < 12; k++) {
      const angle = (k / 12) * Math.PI * 2;
      const x = Math.cos(angle) * ring * 3;
      const z = Math.sin(angle) * ring * 3;
      if (isLand(x, z)) {
        spots.push({ x, z });
        break;
      }
    }
  }
  if (spots.length === 0) spots.push({ x: 0, z: 0 });
  for (let attempt = 0; attempt < 600 && spots.length < count; attempt++) {
    const x = (next() - 0.5) * size * 0.72;
    const z = (next() - 0.5) * size * 0.72;
    if (isLand(x, z) && spots.every((s) => Math.hypot(s.x - x, s.z - z) >= REGION_SPACING)) spots.push({ x, z });
  }
  const templates: Template[] = ['village', 'shrine', 'tower', 'camp'];
  plan.regions = spots.map((s, i) => ({
    name: i === 0 ? 'The library' : (names[i - 1] ?? `Place ${i}`).slice(0, 48),
    template: i === 0 ? 'library' : templates[Math.floor(next() * templates.length)],
    x: s.x,
    z: s.z,
    y: Math.max(water + 1.2, h(s.x, s.z)),
    radius: REGION_RADIUS,
    spot: { x: s.x + 3, z: s.z + 4 },
  }));

  // --- Roads: the shortest tree joining the places, and one more for a loop. ---
  const regions = plan.regions;
  const joined = new Set([0]);
  const edges: [number, number][] = [];
  while (joined.size < regions.length) {
    let best: [number, number] | null = null;
    let bestDistance = Infinity;
    for (const a of joined) {
      for (let b = 0; b < regions.length; b++) {
        if (joined.has(b)) continue;
        const d = Math.hypot(regions[a].x - regions[b].x, regions[a].z - regions[b].z);
        if (d < bestDistance) [best, bestDistance] = [[a, b], d];
      }
    }
    if (!best) break;
    edges.push(best);
    joined.add(best[1]);
  }
  if (regions.length > 3) {
    const extra = regions
      .flatMap((_, a) => regions.map((__, b) => [a, b] as [number, number]))
      .filter(([a, b]) => a < b && !edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a)))
      .sort(([a, b], [c, d]) => Math.hypot(regions[a].x - regions[b].x, regions[a].z - regions[b].z) - Math.hypot(regions[c].x - regions[d].x, regions[c].z - regions[d].z))[0];
    if (extra) edges.push(extra);
  }
  for (const [a, b] of edges) {
    const from = regions[a];
    const to = regions[b];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const samples = Math.max(2, Math.ceil(length / 2));
    const wobble = 6 + next() * 6;
    const phase = next() * 10;
    const path: { x: number; z: number; y: number }[] = [];
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      // A gentle curve, not a ruler's line: sideways, more in the middle.
      const side = Math.sin(t * Math.PI) * Math.sin(phase + t * 5) * wobble;
      const nx = -(to.z - from.z) / length;
      const nz = (to.x - from.x) / length;
      const x = from.x + (to.x - from.x) * t + nx * side;
      const z = from.z + (to.z - from.z) * t + nz * side;
      path.push({ x, z, y: h(x, z) });
    }
    // The road's own height: smoothed, and never under water (a causeway).
    const smooth = path.map((p, k) => {
      const window = path.slice(Math.max(0, k - 5), k + 6);
      const y = window.reduce((sum, q) => sum + q.y, 0) / window.length;
      return { ...p, y: Math.max(water + 0.6, y) };
    });
    smooth[0].y = from.y;
    smooth[smooth.length - 1].y = to.y;
    plan.roads.push(smooth.map(({ x, z }) => ({ x, z })));
    carve(plan, smooth);
  }

  // --- Places are level ground. ---
  for (const region of regions) flatten(plan, region.x, region.z, region.y, region.radius);

  // --- Buildings of each place. ---
  const footprints: { x: number; z: number; r: number }[] = [];
  const put = (asset: string, x: number, z: number, rotation: number, scale = 1) => {
    const info = KIT.get(asset);
    plan.placed.push({ asset, x, y: h(x, z), z, rotation, scale });
    if (info) footprints.push({ x, z, r: info.radius * scale + 1 });
  };
  for (const region of regions) buildPlace(region, put, next);
  // You start across the square from the library, looking at it.
  const hub = regions[0];
  const library = plan.placed.find((p) => p.asset === 'library_0');
  const away = library ? Math.atan2(hub.x - library.x, hub.z - library.z) : 0;
  plan.spawn = { x: hub.x + Math.sin(away) * 11, z: hub.z + Math.cos(away) * 11 };

  // --- Plants and rocks, in clumps, off the roads, water, slopes and buildings. ---
  const flora = Object.entries(biome.flora).flatMap(([asset, perHundred]) => {
    const info = KIT.get(asset);
    return info ? [{ asset, info, perCell: (perHundred * density * 6.25) / 100 }] : [];
  });
  const cell = 2.5;
  const limit = size * 0.47;
  for (let z = -limit; z < limit; z += cell) {
    for (let x = -limit; x < limit; x += cell) {
      const clump = smoothstep(0.35, 0.7, fbm(patches, x * 0.018, z * 0.018, 3) * 0.5 + 0.5);
      for (const { asset, info, perCell } of flora) {
        const small = info.category === 'grass' || info.category === 'flower';
        const tall = info.category === 'tree' || info.category === 'bush';
        const expected = perCell * (tall ? clump * 2.2 : small ? 0.5 + clump : 1);
        let n = Math.floor(expected + next());
        while (n-- > 0) {
          const px = x + next() * cell;
          const pz = z + next() * cell;
          const y = h(px, pz);
          if (y < water + (info.category === 'rock' ? 0 : 0.5)) continue;
          if (roadAt(plan, px, pz) > (tall ? 0.01 : 0.3)) continue;
          if (tall && slope(px, pz) > 0.55) continue;
          if (!small && regions.some((r) => Math.hypot(r.x - px, r.z - pz) < r.radius)) continue;
          if (footprints.some((f) => Math.hypot(f.x - px, f.z - pz) < f.r)) continue;
          plan.placed.push({ asset, x: px, y, z: pz, rotation: next() * Math.PI * 2, scale: 0.8 + next() * 0.45 });
        }
      }
    }
  }
  return plan;
}

/** How much a point is road, 0 to 1. */
export function roadAt(plan: Pick<WorldPlan, 'road' | 'size' | 'segments'>, x: number, z: number): number {
  const { size, segments, road } = plan;
  const step = size / segments;
  const i = Math.round((x + size / 2) / step);
  const j = Math.round((z + size / 2) / step);
  if (i < 0 || j < 0 || i > segments || j > segments) return 0;
  return road[j * (segments + 1) + i];
}

/** Lays a road into the ground: level across, at its own smoothed height, with its mark. */
function carve(plan: WorldPlan, path: { x: number; z: number; y: number }[]): void {
  const { size, segments, heights, road } = plan;
  const row = segments + 1;
  const step = size / segments;
  const reach = 7;
  const best = new Map<number, { d: number; y: number }>();
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k];
    const b = path[k + 1];
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach + size / 2) / step));
    const i1 = Math.min(segments, Math.ceil((Math.max(a.x, b.x) + reach + size / 2) / step));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - reach + size / 2) / step));
    const j1 = Math.min(segments, Math.ceil((Math.max(a.z, b.z) + reach + size / 2) / step));
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz || 1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = -size / 2 + i * step;
        const z = -size / 2 + j * step;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq));
        const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
        const index = j * row + i;
        const seen = best.get(index);
        if (d < reach && (!seen || d < seen.d)) best.set(index, { d, y: a.y + (b.y - a.y) * t });
      }
    }
  }
  for (const [index, { d, y }] of best) {
    const level = 1 - smoothstep(ROAD_WIDTH, reach, d);
    heights[index] = heights[index] * (1 - level) + y * level;
    road[index] = Math.max(road[index], 1 - smoothstep(ROAD_WIDTH * 0.6, ROAD_WIDTH * 1.5, d));
  }
}

/** Levels a round place to `y`, fading into the land around it. */
function flatten(plan: WorldPlan, cx: number, cz: number, y: number, radius: number): void {
  const { size, segments, heights } = plan;
  const row = segments + 1;
  const step = size / segments;
  const reach = radius + 12;
  for (let j = 0; j < row; j++) {
    const z = -size / 2 + j * step;
    if (Math.abs(z - cz) > reach) continue;
    for (let i = 0; i < row; i++) {
      const x = -size / 2 + i * step;
      const d = Math.hypot(x - cx, z - cz);
      if (d > reach) continue;
      const level = 1 - smoothstep(radius, reach, d);
      heights[j * row + i] = heights[j * row + i] * (1 - level) + y * level;
    }
  }
}

type Put = (asset: string, x: number, z: number, rotation: number, scale?: number) => void;

/** The buildings and things of a place, around its middle, facing it. */
function buildPlace(region: Region, put: Put, next: () => number): void {
  const { x, z } = region;
  const turn = next() * Math.PI * 2;
  /** A point `r` from the middle at `angle`, turned with the place. */
  const at = (angle: number, r: number) => ({ x: x + Math.cos(angle + turn) * r, z: z + Math.sin(angle + turn) * r });
  /** Facing the middle from there (the kit's fronts face -z). */
  const facing = (p: { x: number; z: number }) => Math.atan2(p.x - x, p.z - z) + Math.PI;
  const ring = (asset: string, count: number, r: number, from = 0) => {
    for (let k = 0; k < count; k++) {
      const p = at(from + (k / count) * Math.PI * 2, r);
      put(asset, p.x, p.z, facing(p));
    }
  };
  switch (region.template) {
    case 'library': {
      const p = at(-Math.PI / 2, 9);
      put('library_0', p.x, p.z, facing(p));
      ring('house_0', 1, 13, 0.6);
      ring('house_1', 1, 13, 2.6);
      ring('lantern_0', 4, 6, 0.4);
      put('well_0', x + 2, z + 2, next() * 6);
      ring('bench_0', 2, 5, 1.2);
      break;
    }
    case 'village': {
      ring(`house_${Math.floor(next() * 3)}`, 1, 12, 0);
      ring(`house_${Math.floor(next() * 3)}`, 1, 12, 1.6);
      ring(`house_${Math.floor(next() * 3)}`, 1, 12, 3.3);
      ring(`house_${Math.floor(next() * 3)}`, 1, 12, 4.8);
      put('well_0', x, z, next() * 6);
      ring('lantern_0', 3, 6, 0.8);
      ring('barrel_0', 2, 8.5, 0.5);
      ring('crate_0', 2, 8.5, 2.2);
      ring('fence_0', 3, 16, 2.4);
      break;
    }
    case 'shrine': {
      const gate = at(Math.PI / 2, 12);
      put('gate_0', gate.x, gate.z, facing(gate));
      const shrine = at(-Math.PI / 2, 7);
      put('shrine_0', shrine.x, shrine.z, facing(shrine));
      for (const side of [-1, 1]) {
        for (const r of [3, 8]) {
          const p = at(Math.PI / 2 + side * 0.5, r);
          put('lantern_0', p.x, p.z, facing(p));
        }
      }
      ring('bench_0', 2, 5, 0);
      break;
    }
    case 'tower': {
      const tower = at(0, 4);
      put('tower_0', tower.x, tower.z, facing(tower));
      ring('fence_0', 5, 11, 0.7);
      ring('crate_0', 3, 7, 2);
      put('sign_0', at(Math.PI, 9).x, at(Math.PI, 9).z, facing(at(Math.PI, 9)));
      break;
    }
    case 'camp': {
      put('campfire_0', x, z, 0);
      ring('bench_0', 3, 3.2, 0.3);
      ring('barrel_0', 2, 7, 1);
      ring('crate_0', 3, 7.5, 2);
      ring(`house_${Math.floor(next() * 3)}`, 1, 12, 3.9);
      break;
    }
  }
}
