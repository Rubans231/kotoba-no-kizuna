import { describe, expect, it } from 'vitest';
import { generateWorld, heightAt, kitAsset } from './generate';
import { Obstacles, moveWithCollisions } from './movement';

const plan = generateWorld({ seed: 21, biome: 'meadow', names: ['A', 'B', 'C', 'D'] });
const obstacles = new Obstacles(plan);

describe('walking in the world', () => {
  it('walks freely on open ground', () => {
    const { x, z } = plan.spawn;
    const to = moveWithCollisions(plan, obstacles, x, z, 0.1, 0, 0.35);
    expect(to.x).toBeCloseTo(x + 0.1, 5);
  });

  it('does not walk through a tree, and slides past it', () => {
    const tree = plan.placed.find((p) => kitAsset(p.asset)?.category === 'tree')!;
    // Straight at its trunk from the west: ends outside it.
    let at = { x: tree.x - 2, z: tree.z + 0.1 };
    for (let i = 0; i < 40; i++) at = moveWithCollisions(plan, obstacles, at.x, at.z, 0.1, 0, 0.35);
    expect(Math.hypot(at.x - tree.x, at.z - tree.z)).toBeGreaterThanOrEqual(0.45 * tree.scale + 0.35 - 1e-6);
    // And went on around it, not stuck.
    expect(at.x).toBeGreaterThan(tree.x - 1);
  });

  it('does not walk into deep water, nor out of the world', () => {
    // Somewhere under water, if the world has any.
    let deep: { x: number; z: number } | null = null;
    for (let x = -170; x < 170 && !deep; x += 4) for (let z = -170; z < 170 && !deep; z += 4) if (heightAt(plan, x, z) < plan.water - 1) deep = { x, z };
    if (deep) {
      const from = { x: deep.x - 0.2, z: deep.z };
      expect(moveWithCollisions(plan, obstacles, from.x, from.z, 0.2, 0, 0.35)).toEqual(from);
    }
    const edge = plan.size * 0.46;
    expect(moveWithCollisions(plan, obstacles, edge, 0, 5, 0, 0.35).x).toBeLessThanOrEqual(edge);
  });
});
