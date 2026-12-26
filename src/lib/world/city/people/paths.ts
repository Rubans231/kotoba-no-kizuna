import { BLOCK, PITCH, RIVER, RIVER_ROW } from '../plan';
import type { CityPlan } from '../plan';

/**
 * How people get about: the pavement round each block (a ring, between the
 * street furniture and the shops), the crossings at its corners, and the
 * bridges over the river. A route is a line of waypoints; a waypoint that is
 * reached by crossing a road says which way its cars go, so that walkers wait
 * for their red. Pure.
 */

/** From a block's middle to its ring of pavement. */
export const RING = BLOCK / 2 - 3.3;
const PERIMETER = RING * 8;
/** Over the river, on the bridge's pavement: from the middle of the street. */
const ON_BRIDGE = 9.5;

export type Axis = 'x' | 'z';

export interface Waypoint {
  x: number;
  z: number;
  /** Getting here crosses a road whose cars go along this axis. */
  cross?: Axis;
}

/** A place on a block's ring: the block's number in plan.blocks, and how far round (clockwise from its north-west corner). */
export interface RingPoint {
  block: number;
  s: number;
}

interface Edge {
  to: number;
  length: number;
  /** After the start, up to the end. */
  points: Waypoint[];
}

const wrap = (s: number) => ((s % PERIMETER) + PERIMETER) % PERIMETER;

/** Where on the ring of the block at (bx, bz) the point `s` is. Pure. */
export function ringAt(bx: number, bz: number, s: number): { x: number; z: number } {
  const at = wrap(s);
  const edge = Math.min(3, Math.floor(at / (RING * 2)));
  const on = at - edge * RING * 2 - RING;
  const [x, z] = [
    [on, -RING],
    [RING, on],
    [-on, RING],
    [-RING, -on],
  ][edge];
  return { x: bx + x, z: bz + z };
}

/** The point of the ring of the block at (bx, bz) nearest to (x, z). Pure. */
export function ringParam(bx: number, bz: number, x: number, z: number): number {
  const dx = Math.max(-RING, Math.min(RING, x - bx));
  const dz = Math.max(-RING, Math.min(RING, z - bz));
  if (Math.abs(z - bz) >= Math.abs(x - bx)) return z < bz ? RING + dx : 5 * RING - dx;
  return x > bx ? 3 * RING + dz : 7 * RING - dz;
}

/** Which way the ring goes at `s`, radians (0 is +z): clockwise seen from above. Pure. */
export function ringHeading(s: number): number {
  const edge = Math.min(3, Math.floor(wrap(s) / (RING * 2)));
  return [Math.PI / 2, 0, -Math.PI / 2, Math.PI][edge];
}

export class Streets {
  readonly blocks: CityPlan['blocks'];
  private readonly grid = new Map<string, number>();
  private readonly edges: Edge[][];

  constructor(plan: Pick<CityPlan, 'blocks'>) {
    this.blocks = plan.blocks;
    plan.blocks.forEach((b, i) => this.grid.set(`${Math.round(b.x / PITCH)},${Math.round(b.z / PITCH)}`, i));
    this.edges = Array.from({ length: plan.blocks.length * 4 }, () => []);
    const corner = (b: number, c: number): Waypoint => ringAt(this.blocks[b].x, this.blocks[b].z, c * RING * 2);
    /** Both ways: the points after `a`'s corner, each with the road crossed to reach it. */
    const join = (a: number, b: number, via: { x: number; z: number }[], crossings: (Axis | undefined)[]) => {
      const all = [corner(a >> 2, a & 3), ...via, corner(b >> 2, b & 3)];
      const length = all.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - all[k].x, p.z - all[k].z), 0);
      const forward = all.slice(1).map((p, k) => ({ x: p.x, z: p.z, ...(crossings[k] ? { cross: crossings[k] } : {}) }));
      const back = all.slice(0, -1).reverse().map((p, k, list) => ({ x: p.x, z: p.z, ...(crossings[list.length - 1 - k] ? { cross: crossings[list.length - 1 - k] } : {}) }));
      this.edges[a].push({ to: b, length, points: forward });
      this.edges[b].push({ to: a, length, points: back });
    };
    plan.blocks.forEach((b, i) => {
      for (let c = 0; c < 4; c++) join(i * 4 + c, i * 4 + ((c + 1) & 3), [], []);
      const gi = Math.round(b.x / PITCH);
      const gj = Math.round(b.z / PITCH);
      const east = this.grid.get(`${gi + 1},${gj}`);
      if (east !== undefined) {
        // North-east to north-west, south-east to south-west: across a street whose cars go along z.
        join(i * 4 + 1, east * 4 + 0, [], ['z']);
        join(i * 4 + 2, east * 4 + 3, [], ['z']);
      }
      const south = this.grid.get(`${gi},${gj + 1}`);
      if (south !== undefined) {
        join(i * 4 + 3, south * 4 + 0, [], ['x']);
        join(i * 4 + 2, south * 4 + 1, [], ['x']);
      } else if (gj + 1 === RIVER_ROW) {
        const beyond = this.grid.get(`${gi},${gj + 2}`);
        if (beyond === undefined) return;
        const far = this.blocks[beyond].z;
        // Over a bridge, on its pavement: across the street on this bank, along the bridge, across the street on the other.
        for (const [from, to, side] of [[2, 1, 1], [3, 0, -1]] as const) {
          const x = b.x + side * (PITCH / 2 - ON_BRIDGE);
          join(i * 4 + from, beyond * 4 + to, [{ x, z: b.z + RING }, { x, z: RIVER.from - 2.5 }, { x, z: RIVER.to + 2.5 }, { x, z: far - RING }], [undefined, 'x', undefined, 'x', undefined]);
        }
      }
    });
  }

  /** The block (by its number) whose ring is nearest to (x, z). */
  blockAt(x: number, z: number): number {
    const gi = Math.round(x / PITCH);
    let gj = Math.round(z / PITCH);
    if (gj === RIVER_ROW) gj += z > gj * PITCH ? 1 : -1;
    const found = this.grid.get(`${gi},${gj}`);
    if (found !== undefined) return found;
    let best = 0;
    let bestD = Infinity;
    this.blocks.forEach((b, i) => {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** The ring point nearest to (x, z). */
  nearest(x: number, z: number): RingPoint {
    const block = this.blockAt(x, z);
    const b = this.blocks[block];
    return { block, s: ringParam(b.x, b.z, x, z) };
  }

  point(at: RingPoint): { x: number; z: number } {
    const b = this.blocks[at.block];
    return ringAt(b.x, b.z, at.s);
  }

  /** Round a block's ring from one point to another, the shorter way: the corners on the way, then the end. */
  private round(block: number, from: number, to: number): Waypoint[] {
    const b = this.blocks[block];
    const a = wrap(from);
    let d = wrap(to - a);
    const forward = d <= PERIMETER / 2;
    if (!forward) d = PERIMETER - d;
    const points: Waypoint[] = [];
    const side = RING * 2;
    if (forward) {
      for (let c = Math.floor(a / side + 1e-9) + 1; c * side < a + d - 1e-6; c++) points.push(ringAt(b.x, b.z, c * side));
    } else {
      for (let c = Math.ceil(a / side - 1e-9) - 1; c * side > a - d + 1e-6; c--) points.push(ringAt(b.x, b.z, c * side));
    }
    points.push(ringAt(b.x, b.z, to));
    return points;
  }

  private ringDistance(from: number, to: number): number {
    const d = wrap(to - from);
    return Math.min(d, PERIMETER - d);
  }

  /** The way from one ring point to another, along pavements and over crossings. */
  route(from: RingPoint, to: RingPoint): Waypoint[] {
    if (from.block === to.block) return this.round(from.block, from.s, to.s);
    const n = this.edges.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const via = new Array<Edge | null>(n).fill(null);
    const done = new Uint8Array(n);
    for (let c = 0; c < 4; c++) dist[from.block * 4 + c] = this.ringDistance(from.s, c * RING * 2);
    // Few nodes: a plain Dijkstra without a heap is quick enough.
    for (;;) {
      let u = -1;
      for (let k = 0; k < n; k++) if (!done[k] && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
      if (u < 0) break;
      done[u] = 1;
      if (u >> 2 === to.block) continue;
      for (const edge of this.edges[u]) {
        const d = dist[u] + edge.length;
        if (d < dist[edge.to]) {
          dist[edge.to] = d;
          prev[edge.to] = u;
          via[edge.to] = edge;
        }
      }
    }
    let end = -1;
    let best = Infinity;
    for (let c = 0; c < 4; c++) {
      const node = to.block * 4 + c;
      const d = dist[node] + this.ringDistance(c * RING * 2, to.s);
      if (d < best) [end, best] = [node, d];
    }
    if (end < 0) return [this.point(to)];
    const chain: Edge[] = [];
    let start = end;
    while (via[start]) {
      chain.unshift(via[start]!);
      start = prev[start];
    }
    const points = this.round(from.block, from.s, (start & 3) * RING * 2);
    for (const edge of chain) points.push(...edge.points);
    points.push(...this.round(to.block, (end & 3) * RING * 2, to.s));
    // No point twice in a row.
    return points.filter((p, k) => k === 0 || Math.hypot(p.x - points[k - 1].x, p.z - points[k - 1].z) > 0.01 || p.cross);
  }
}
