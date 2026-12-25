import { heightAt, kitAsset } from './generate';
import type { WorldPlan } from './generate';

/**
 * Walking in the world: what is in the way (trees, rocks, buildings, as
 * circles on the ground) and a step that slides along them, stops at deep
 * water and cliffs, and stays inside the world. Pure, for the scene and tests.
 */

interface Circle {
  x: number;
  z: number;
  r: number;
}

/** How much of an asset's footprint is solid: a tree only its trunk, a house most of its walls. */
const SOLID: Record<string, number> = { tree: 0, rock: 0.75, building: 0.72, landmark: 0.72, prop: 0.7 };
const TRUNK = 0.45;
const CELL = 8;

/** The obstacles of a world, in a grid of cells so that a step only looks at those nearby. */
export class Obstacles {
  private readonly cells = new Map<string, Circle[]>();

  constructor(plan: Pick<WorldPlan, 'placed'>) {
    for (const p of plan.placed) {
      const info = kitAsset(p.asset);
      if (!info?.collide) continue;
      const share = SOLID[info.category];
      if (share === undefined) continue;
      const r = (info.category === 'tree' ? TRUNK : info.radius * share) * p.scale;
      const key = this.key(p.x, p.z);
      this.cells.set(key, [...(this.cells.get(key) ?? []), { x: p.x, z: p.z, r }]);
    }
  }

  private key(x: number, z: number): string {
    return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  }

  /** Those that could touch a circle of `radius` at (x, z). The largest building is under 8 m across. */
  near(x: number, z: number): Circle[] {
    const found: Circle[] = [];
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) found.push(...(this.cells.get(`${cx + i},${cz + j}`) ?? []));
    return found;
  }
}

/** Climbing more than this per metre is a cliff. */
const MAX_CLIMB = 1.1;
/** Deeper than this under the water line is too deep to wade. */
const WADE = 0.25;

/**
 * One step of `radius` from (x, z) by (dx, dz): pushed out of obstacles so
 * that it slides along them, and not taken into deep water, up a cliff or
 * out of the world. Returns where it ends. Pure.
 */
export function moveWithCollisions(plan: WorldPlan, obstacles: Obstacles, x: number, z: number, dx: number, dz: number, radius: number): { x: number; z: number } {
  let nx = x + dx;
  let nz = z + dz;
  for (const o of obstacles.near(nx, nz)) {
    const ox = nx - o.x;
    const oz = nz - o.z;
    const d = Math.hypot(ox, oz);
    const min = o.r + radius;
    if (d < min && d > 1e-6) {
      nx = o.x + (ox / d) * min;
      nz = o.z + (oz / d) * min;
    }
  }
  const limit = plan.size * 0.46;
  nx = Math.max(-limit, Math.min(limit, nx));
  nz = Math.max(-limit, Math.min(limit, nz));
  const from = heightAt(plan, x, z);
  const to = heightAt(plan, nx, nz);
  const step = Math.hypot(nx - x, nz - z);
  if (to < plan.water - WADE) return { x, z };
  if (step > 1e-6 && (to - from) / step > MAX_CLIMB) return { x, z };
  return { x: nx, z: nz };
}
