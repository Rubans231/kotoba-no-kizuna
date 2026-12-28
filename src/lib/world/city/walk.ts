import { BLOCK, KERB, PITCH, RIVER, ROAD, SIZE, STREETS } from './plan';
import type { CityPlan, Solid } from './plan';

/**
 * Getting around the city: which way the keys go from where the camera
 * looks, what is solid, where the ground is, and how far back the camera can
 * be before a building is in its way. Pure, for the scene and the tests.
 */

const CELL = 20;
const EDGE = SIZE / 2 - 1;
/** Half a bridge over the river, its pavements included. */
export const DECK = ROAD / 2 + 3;

/** Which way to go, radians (0 is +z), for the keys and the camera's yaw. The camera is at +yaw from you, so right subtracts. */
export function heading(yaw: number, forward: number, strafe: number): number {
  return yaw + Math.PI - Math.atan2(strafe, forward);
}

const onBridge = (x: number) => STREETS.some((street) => Math.abs(street - x) < DECK);

/** The ground: the kerb on pavements and squares, the road between. */
export function groundAt(x: number, z: number): number {
  const dx = Math.abs(x - Math.round(x / PITCH) * PITCH);
  const dz = Math.abs(z - Math.round(z / PITCH) * PITCH);
  return dx < BLOCK / 2 && dz < BLOCK / 2 && !(z > RIVER.from && z < RIVER.to) ? KERB : 0;
}

export class CitySolids {
  private readonly cells = new Map<string, Solid[]>();

  constructor(plan: Pick<CityPlan, 'solids'>) {
    for (const solid of plan.solids) {
      const [hw, hd] = 'r' in solid ? [solid.r, solid.r] : [solid.hw, solid.hd];
      for (let i = Math.floor((solid.x - hw - 1) / CELL); i <= Math.floor((solid.x + hw + 1) / CELL); i++) {
        for (let j = Math.floor((solid.z - hd - 1) / CELL); j <= Math.floor((solid.z + hd + 1) / CELL); j++) {
          const key = `${i},${j}`;
          const here = this.cells.get(key);
          if (here) here.push(solid);
          else this.cells.set(key, [solid]);
        }
      }
    }
  }

  at(x: number, z: number): readonly Solid[] {
    return this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
  }

  /** A step from (x, z): slid along what is solid, kept out of the river and in the city. */
  move(x: number, z: number, dx: number, dz: number, radius: number): { x: number; z: number } {
    let at = { x, z };
    // In small steps, so that a slow frame doesn't go through a wall.
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    for (let k = 0; k < steps; k++) at = this.step(at.x, at.z, dx / steps, dz / steps, radius);
    return at;
  }

  private step(x: number, z: number, dx: number, dz: number, radius: number): { x: number; z: number } {
    let nx = x + dx;
    let nz = z + dz;
    for (const solid of this.at(nx, nz)) {
      if ('r' in solid) {
        const d = Math.hypot(nx - solid.x, nz - solid.z);
        const least = solid.r + radius;
        if (d < least && d > 1e-6) {
          nx = solid.x + ((nx - solid.x) / d) * least;
          nz = solid.z + ((nz - solid.z) / d) * least;
        }
      } else {
        const outX = solid.hw + radius - Math.abs(nx - solid.x);
        const outZ = solid.hd + radius - Math.abs(nz - solid.z);
        if (outX <= 0 || outZ <= 0) continue;
        if (outX < outZ) nx += outX * (Math.sign(nx - solid.x) || 1);
        else nz += outZ * (Math.sign(nz - solid.z) || 1);
      }
    }
    if (nz > RIVER.from - radius && nz < RIVER.to + radius && !onBridge(nx)) {
      const wasOver = z > RIVER.from - radius + 1e-6 && z < RIVER.to + radius - 1e-6;
      // Along the parapet of a bridge, or along the embankment.
      if (wasOver && onBridge(x)) nx = x;
      else nz = z <= (RIVER.from + RIVER.to) / 2 ? RIVER.from - radius : RIVER.to + radius;
    }
    return { x: Math.max(-EDGE, Math.min(EDGE, nx)), z: Math.max(-EDGE, Math.min(EDGE, nz)) };
  }

  /** How far along `to` from `from` the camera can be: 1, or just short of the first building between. */
  clearTo(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): number {
    const steps = Math.max(4, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.2));
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const x = from.x + (to.x - from.x) * f;
      const y = from.y + (to.y - from.y) * f;
      const z = from.z + (to.z - from.z) * f;
      for (const solid of this.at(x, z)) {
        if ('r' in solid || y > solid.h) continue;
        if (Math.abs(x - solid.x) >= solid.hw + 0.35 || Math.abs(z - solid.z) >= solid.hd + 0.35) continue;
        // Just where it goes in, and not at the step before: the camera would jump from step to step.
        let [free, shut] = [(k - 1) / steps, f];
        for (let half = 0; half < 8; half++) {
          const g = (free + shut) / 2;
          const inside = Math.abs(from.x + (to.x - from.x) * g - solid.x) < solid.hw + 0.35 && Math.abs(from.z + (to.z - from.z) * g - solid.z) < solid.hd + 0.35 && from.y + (to.y - from.y) * g <= solid.h;
          if (inside) shut = g;
          else free = g;
        }
        return free;
      }
    }
    return 1;
  }
}
