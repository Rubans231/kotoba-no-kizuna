import { describe, expect, it } from 'vitest';
import { BIOME_IDS, biomeFor } from './biomes';
import { generateWorld, heightAt, kitAsset, roadAt } from './generate';
import { hashText } from './random';

const NAMES = ['Greetings', 'Keigo', 'Refusing politely', 'Counters', 'Verbs of giving'];

describe('a world from a seed', () => {
  it('is the same world for the same seed, and another for another', () => {
    const a = generateWorld({ seed: 42, biome: 'meadow', names: NAMES });
    const b = generateWorld({ seed: 42, biome: 'meadow', names: NAMES });
    const c = generateWorld({ seed: 43, biome: 'meadow', names: NAMES });
    expect(b.placed).toEqual(a.placed);
    expect(Array.from(b.heights)).toEqual(Array.from(a.heights));
    expect(c.placed).not.toEqual(a.placed);
  });

  it('has a place for each topic (4 to 8 with the hub), on level land above the water', () => {
    const plan = generateWorld({ seed: hashText('subject_japanese'), biome: 'sakura', names: NAMES });
    expect(plan.regions.length).toBe(NAMES.length + 1);
    expect(plan.regions[0]).toMatchObject({ name: 'The library', template: 'library' });
    expect(plan.regions.slice(1).map((r) => r.name)).toEqual(NAMES.slice(0, plan.regions.length - 1));
    for (const region of plan.regions) {
      expect(region.y).toBeGreaterThan(plan.water);
      // Level: the ground across the place hardly changes.
      for (const [dx, dz] of [[8, 0], [0, 8], [-8, 0], [0, -8]]) expect(Math.abs(heightAt(plan, region.x + dx, region.z + dz) - region.y)).toBeLessThan(0.6);
    }
    expect(heightAt(plan, plan.spawn.x, plan.spawn.z)).toBeGreaterThan(plan.water);
  });

  it('joins every place by road', () => {
    const plan = generateWorld({ seed: 7, biome: 'forest', names: NAMES });
    expect(plan.roads.length).toBeGreaterThanOrEqual(plan.regions.length - 1);
    for (const region of plan.regions) {
      const touches = plan.roads.some((road) => [road[0], road.at(-1)!].some((end) => Math.hypot(end.x - region.x, end.z - region.z) < 1));
      expect(touches).toBe(true);
    }
  });

  it('keeps trees off the roads, out of the water and out of the places', () => {
    const plan = generateWorld({ seed: 11, biome: 'meadow', names: NAMES });
    const trees = plan.placed.filter((p) => kitAsset(p.asset)?.category === 'tree');
    expect(trees.length).toBeGreaterThan(200);
    for (const tree of trees) {
      expect(roadAt(plan, tree.x, tree.z)).toBeLessThan(0.05);
      expect(tree.y).toBeGreaterThan(plan.water);
      for (const region of plan.regions) expect(Math.hypot(region.x - tree.x, region.z - tree.z)).toBeGreaterThanOrEqual(region.radius);
    }
  });

  it('works for every biome, and the stress test has several times the plants', () => {
    for (const biome of BIOME_IDS) {
      const plan = generateWorld({ seed: 5, biome, names: NAMES });
      expect(plan.placed.length, biome).toBeGreaterThan(500);
      expect(plan.placed.every((p) => kitAsset(p.asset)), biome).toBe(true);
    }
    const normal = generateWorld({ seed: 5, biome: 'meadow', names: NAMES }).placed.length;
    expect(generateWorld({ seed: 5, biome: 'meadow', names: NAMES, density: 3 }).placed.length).toBeGreaterThan(normal * 2.5);
  });

  it('is quick enough to make when the page opens', () => {
    const start = performance.now();
    generateWorld({ seed: 9, biome: 'sakura', names: NAMES });
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it('puts Japanese under cherry blossom, the others by seed', () => {
    expect(biomeFor('ja', 3)).toBe('sakura');
    expect(biomeFor('', 3)).not.toBe('sakura');
  });
});
