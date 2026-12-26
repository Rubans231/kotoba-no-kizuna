import { PITCH, ROAD, STREETS } from './plan';
import { greenFor } from './traffic';

/**
 * The cab's ride: from the kerb where it picked the player up to the kerb
 * by the destination, through the streets (never a U-turn at a crossing,
 * on the right, rounding the corners), stopping at red and behind the car
 * ahead. The route is found over the crossings of the grid. Pure, for the
 * scene and the tests.
 */

/** A point at the kerb, and the way a car there faces (0 is +z, π/2 is +x), as phone.ts's kerbNear. */
export interface Kerb {
  x: number;
  z: number;
  turn: number;
}

export interface Route {
  points: { x: number; z: number }[];
  /** How far along the route each point is, m. */
  along: number[];
  length: number;
  /** The stop lines before the crossings: where, and for which way's green. */
  stops: { s: number; axis: 'x' | 'z' }[];
  /** Where it turns (slowing down for it). */
  corners: number[];
}

type Axis = 'x' | 'z';
interface Heading {
  axis: Axis;
  dir: 1 | -1;
}

/** The lane the cab drives in, from the street's middle. */
export const CAB_LANE = 5.4;
/** Where it stops before a crossing's middle (as the traffic does). */
const STOP_LINE = ROAD / 2 + 4;
const ROUND = 6;
const CRUISE = 13;
const PULLING = 4.5;
const BRAKING = 9;
const GAP = 2.5;
const CAB_LENGTH = 4.8;

const headingOf = (turn: number): Heading => {
  const sx = Math.sin(turn);
  const sz = Math.cos(turn);
  return Math.abs(sx) > Math.abs(sz) ? { axis: 'x', dir: sx > 0 ? 1 : -1 } : { axis: 'z', dir: sz > 0 ? 1 : -1 };
};
const nearestStreet = (v: number) => STREETS.reduce((best, s, i) => (Math.abs(s - v) < Math.abs(STREETS[best] - v) ? i : best), 0);
/** The lane's line for a heading on a street: the coordinate across. */
const laneAcross = (street: number, h: Heading) => (h.axis === 'x' ? street + CAB_LANE * h.dir : street - CAB_LANE * h.dir);
const point = (h: Heading, along: number, across: number) => (h.axis === 'x' ? { x: along, z: across } : { x: across, z: along });
const vec = (h: Heading) => (h.axis === 'x' ? { x: h.dir, z: 0 } : { x: 0, z: h.dir });
const same = (a: Heading, b: Heading) => a.axis === b.axis && a.dir === b.dir;
const opposite = (a: Heading, b: Heading) => a.axis === b.axis && a.dir !== b.dir;
const HEADINGS: Heading[] = [{ axis: 'x', dir: 1 }, { axis: 'x', dir: -1 }, { axis: 'z', dir: 1 }, { axis: 'z', dir: -1 }];

/** Where a kerb is on the grid: its street (by index), how far along, the way it faces. */
function onGrid(kerb: Kerb) {
  const h = headingOf(kerb.turn);
  const across = h.axis === 'x' ? kerb.z : kerb.x;
  const along = h.axis === 'x' ? kerb.x : kerb.z;
  return { h, street: nearestStreet(across), along };
}

/** The crossing at (i, j): STREETS[i] along x, STREETS[j] along z. */
interface Node {
  i: number;
  j: number;
}

/** The way through the crossings, from a kerb to a kerb. Pure. */
export function cabRoute(from: Kerb, to: Kerb): Route {
  const a = onGrid(from);
  const b = onGrid(to);
  // The crossing ahead of the start; the one before the end.
  const ahead = STREETS.map((s, k) => ({ s, k })).filter(({ s }) => s * a.h.dir > a.along * a.h.dir + 1).sort((p, q) => (p.s - q.s) * a.h.dir)[0]?.k;
  const behind = STREETS.map((s, k) => ({ s, k })).filter(({ s }) => s * b.h.dir < b.along * b.h.dir - 1).sort((p, q) => (q.s - p.s) * b.h.dir)[0]?.k;
  const nodeOn = (street: number, h: Heading, k: number): Node => (h.axis === 'x' ? { i: k, j: street } : { i: street, j: k });
  const direct = same(a.h, b.h) && a.street === b.street && b.along * a.h.dir > a.along * a.h.dir && (ahead === undefined || STREETS[ahead] * a.h.dir > b.along * a.h.dir);
  // Crossings passed, each with the way in and the way out.
  const path: { node: Node; in: Heading; out: Heading }[] = [];
  if (!direct && ahead !== undefined && behind !== undefined) {
    const start = nodeOn(a.street, a.h, ahead);
    const end = nodeOn(b.street, b.h, behind);
    const key = (n: Node, h: Heading) => `${n.i},${n.j},${h.axis}${h.dir}`;
    const cost = new Map<string, number>([[key(start, a.h), 0]]);
    const back = new Map<string, { n: Node; h: Heading } | null>([[key(start, a.h), null]]);
    const open: { n: Node; h: Heading; c: number }[] = [{ n: start, h: a.h, c: 0 }];
    let found: { n: Node; h: Heading } | null = null;
    while (open.length) {
      open.sort((p, q) => p.c - q.c);
      const { n, h, c } = open.shift()!;
      if (c > (cost.get(key(n, h)) ?? Infinity)) continue;
      if (n.i === end.i && n.j === end.j && !opposite(h, b.h)) {
        found = { n, h };
        break;
      }
      for (const out of HEADINGS) {
        if (opposite(out, h)) continue;
        const m = { i: n.i + (out.axis === 'x' ? out.dir : 0), j: n.j + (out.axis === 'z' ? out.dir : 0) };
        if (m.i < 0 || m.j < 0 || m.i >= STREETS.length || m.j >= STREETS.length) continue;
        const c2 = c + PITCH + (same(out, h) ? 0 : 25);
        if (c2 < (cost.get(key(m, out)) ?? Infinity)) {
          cost.set(key(m, out), c2);
          back.set(key(m, out), { n, h });
          open.push({ n: m, h: out, c: c2 });
        }
      }
    }
    if (found) {
      const chain: { n: Node; h: Heading }[] = [];
      for (let at: { n: Node; h: Heading } | null = found; at; at = back.get(key(at.n, at.h)) ?? null) chain.unshift(at);
      chain.forEach((c, k) => path.push({ node: c.n, in: c.h, out: chain[k + 1]?.h ?? b.h }));
    }
  }

  // --- Into points. ---
  const points: { x: number; z: number }[] = [{ x: from.x, z: from.z }];
  const marks: { at: number; axis: Axis }[] = [];
  const corners: number[] = [];
  const firstCentre = path.length ? (a.h.axis === 'x' ? STREETS[path[0].node.i] : STREETS[path[0].node.j]) : b.along;
  const merge = Math.max(1, Math.min(8, Math.abs(firstCentre - a.along) - STOP_LINE - 1));
  if (!direct || Math.abs(b.along - a.along) > 18) points.push(point(a.h, a.along + merge * a.h.dir, laneAcross(STREETS[a.street], a.h)));
  for (const { node, in: hin, out } of path) {
    const cx = STREETS[node.i];
    const cz = STREETS[node.j];
    const centreAlong = hin.axis === 'x' ? cx : cz;
    const across = laneAcross(hin.axis === 'x' ? cz : cx, hin);
    marks.push({ at: points.length, axis: hin.axis });
    points.push(point(hin, centreAlong - STOP_LINE * hin.dir, across));
    if (same(hin, out)) continue;
    // The corner: where the lane in meets the lane out, rounded.
    const outAcross = laneAcross(out.axis === 'x' ? cz : cx, out);
    const corner = hin.axis === 'x' ? { x: outAcross, z: across } : { x: across, z: outAcross };
    const vi = vec(hin);
    const vo = vec(out);
    const p0 = { x: corner.x - vi.x * ROUND, z: corner.z - vi.z * ROUND };
    const p2 = { x: corner.x + vo.x * ROUND, z: corner.z + vo.z * ROUND };
    corners.push(points.length + 3);
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      points.push({ x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * corner.x + t * t * p2.x, z: (1 - t) ** 2 * p0.z + 2 * (1 - t) * t * corner.z + t * t * p2.z });
    }
  }
  const lastCentre = path.length ? (b.h.axis === 'x' ? STREETS[path[path.length - 1].node.i] : STREETS[path[path.length - 1].node.j]) : a.along;
  const settle = Math.max(1, Math.min(8, Math.abs(b.along - lastCentre) - ROUND - CAB_LANE - 1));
  if (!direct || Math.abs(b.along - a.along) > 18) points.push(point(b.h, b.along - settle * b.h.dir, laneAcross(STREETS[b.street], b.h)));
  points.push({ x: to.x, z: to.z });

  const along = [0];
  for (let k = 1; k < points.length; k++) along.push(along[k - 1] + Math.hypot(points[k].x - points[k - 1].x, points[k].z - points[k - 1].z));
  return {
    points,
    along,
    length: along[along.length - 1],
    stops: marks.map((m) => ({ s: along[m.at], axis: m.axis })),
    corners: corners.map((k) => along[Math.min(k, along.length - 1)]),
  };
}

/** Where on the route, and the way it faces there. Pure. */
export function routeAt(route: Route, s: number): { x: number; z: number; turn: number } {
  const { points, along } = route;
  const d = Math.max(0, Math.min(route.length, s));
  let k = 1;
  while (k < along.length - 1 && along[k] < d) k++;
  const a = points[k - 1];
  const b = points[k];
  const span = along[k] - along[k - 1] || 1;
  const t = (d - along[k - 1]) / span;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, turn: Math.atan2(b.x - a.x, b.z - a.z) };
}

export interface Ride {
  route: Route;
  /** How far along, m; how fast, m/s. */
  s: number;
  speed: number;
}

export function newRide(route: Route): Ride {
  return { route, s: 0, speed: 0 };
}

/**
 * One tick of the ride: on towards the end, braking for the corners, for the
 * red light at the next crossing, and for whatever is in the lane ahead
 * (`others`: the traffic, with their lengths). `time` is the traffic's clock. Pure.
 */
export function stepRide(ride: Ride, time: number, dt: number, others: readonly { x: number; z: number; length: number }[] = []): void {
  const { route } = ride;
  let room = route.length - ride.s;
  const green = greenFor(time);
  for (const stop of route.stops) {
    const toLine = stop.s - ride.s;
    if (toLine < -0.4) continue;
    if (green !== stop.axis && toLine < 40) room = Math.min(room, toLine);
    break;
  }
  const here = routeAt(route, ride.s);
  const fx = Math.sin(here.turn);
  const fz = Math.cos(here.turn);
  for (const o of others) {
    const dx = o.x - here.x;
    const dz = o.z - here.z;
    const front = dx * fx + dz * fz;
    if (front <= 0 || front > 35 || Math.abs(dx * fz - dz * fx) > 1.6) continue;
    room = Math.min(room, front - (o.length + CAB_LENGTH) / 2 - GAP);
  }
  let allowed = room <= 0.05 ? 0 : Math.min(CRUISE, Math.sqrt(2 * BRAKING * room));
  for (const c of route.corners) {
    const to = c - ride.s;
    if (to < -ROUND || to > 40) continue;
    allowed = Math.min(allowed, 6 + Math.max(0, to - ROUND) * 0.4);
    break;
  }
  ride.speed = allowed < ride.speed ? allowed : Math.min(allowed, ride.speed + PULLING * dt);
  ride.s = Math.min(route.length, ride.s + Math.min(ride.speed * dt, Math.max(0, room)));
}

export function rideOver(ride: Ride): boolean {
  return ride.s >= ride.route.length - 0.05;
}
