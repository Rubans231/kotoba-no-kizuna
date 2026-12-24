import { describe, expect, it } from 'vitest';
import { consolationPool, pickConsolation } from './consolation';

describe('the consolation prize', () => {
  it('is a look the player does not have, and one that is always on sale', () => {
    const pool = consolationPool({ owned: [] });
    expect(pool.length).toBeGreaterThan(4);
    expect(pool.every((c) => c.price && !c.rotation)).toBe(true);
    expect(pool.some((c) => c.kind === 'title')).toBe(true);
  });

  it('never gives what is owned, and runs out', () => {
    const owned: string[] = [];
    for (let i = 0; i < 100; i++) {
      const got = pickConsolation({ owned });
      if (!got) break;
      expect(owned).not.toContain(got.id);
      owned.push(got.id);
    }
    expect(pickConsolation({ owned })).toBeNull();
    expect(owned.length).toBe(consolationPool({ owned: [] }).length);
  });
});
