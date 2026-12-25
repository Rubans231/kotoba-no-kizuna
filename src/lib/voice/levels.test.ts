import { describe, expect, it } from 'vitest';
import { createLevel } from './levels';

describe('a level', () => {
  it('tells its listeners about a change, until they unsubscribe', () => {
    const level = createLevel();
    const heard: number[] = [];
    const unsubscribe = level.subscribe((value) => heard.push(value));
    level.set(0.1);
    level.set(0.2);
    unsubscribe();
    level.set(0.3);
    expect(heard).toEqual([0.1, 0.2]);
    expect(level.get()).toBe(0.3);
  });

  it('says nothing when the value stays the same', () => {
    const level = createLevel();
    let calls = 0;
    level.subscribe(() => calls++);
    level.set(0);
    level.set(0.5);
    level.set(0.5);
    expect(calls).toBe(1);
  });
});
