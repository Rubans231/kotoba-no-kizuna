import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = { settings: { generationPaused: false }, generation: {} as Record<string, unknown> };
vi.mock('../../store/useBoundStore', () => ({
  useBoundStore: {
    getState: () => ({ ...state, patchGeneration: (p: object) => Object.assign(state.generation, p) }),
  },
}));
vi.mock('../settings', () => ({
  changeSettings: (patch: { generationPaused: boolean }) => Object.assign(state.settings, patch),
}));
const { addProducer, countMissing, hurry, pauseGeneration, requestGeneration, resumeGeneration } = await import('./queue');

/** A producer of `names` that remembers what it made, as a real one does on disk. */
function producer(names: string[], onRun: (name: string) => void = () => {}) {
  const made = new Set<string>();
  return {
    made,
    group: 'Test',
    available: () => true,
    missing: () =>
      names
        .filter((name) => !made.has(name))
        .map((name) => ({
          key: name,
          label: name,
          run: async () => {
            onRun(name);
            made.add(name);
          },
        })),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('generation queue', () => {
  beforeEach(() => {
    state.settings.generationPaused = false;
  });

  it('stops after the current item when paused, and continues with what is left', async () => {
    const items = producer(['a', 'b', 'c', 'd'], (name) => name === 'b' && pauseGeneration());
    addProducer(items);
    requestGeneration();
    await settle();
    expect([...items.made]).toEqual(['a', 'b']);
    expect(await countMissing()).toBe(2);
    resumeGeneration();
    await settle();
    expect([...items.made]).toEqual(['a', 'b', 'c', 'd']);
    expect(state.generation).toMatchObject({ running: false, done: 2, total: 2 });
  });

  it("skips what failed until it is started again, and doesn't run while paused", async () => {
    let fail = true;
    const tries: string[] = [];
    addProducer({
      group: 'Flaky',
      available: () => true,
      missing: () =>
        fail || tries.length < 2
          ? [
              {
                key: 'x',
                label: 'x',
                run: async () => {
                  tries.push('x');
                  if (fail) throw new Error('boom');
                },
              },
            ]
          : [],
    });
    requestGeneration();
    await settle();
    expect(tries).toEqual(['x']);
    expect(state.generation.error).toBe('x: boom');
    pauseGeneration();
    requestGeneration();
    await settle();
    expect(tries).toEqual(['x']);
    fail = false;
    resumeGeneration();
    await settle();
    expect(tries).toEqual(['x', 'x']);
  });

  it('keeps going when one producer cannot say what is missing', async () => {
    const made: string[] = [];
    addProducer({ group: 'Broken', available: () => true, missing: () => { throw new Error('boom'); } });
    addProducer(producer(['after-broken'], (n) => made.push(n)));
    requestGeneration();
    await settle();
    await settle();
    expect(made).toContain('after-broken');
  });

  it('lets what the player is waiting for go next, after the item in hand, and tries its failures again', async () => {
    const order: string[] = [];
    let failOnce = true;
    const wanted = {
      group: 'Wanted',
      available: () => true,
      made: new Set<string>(),
      missing() {
        return this.made.has('w1') ? [] : [{ key: 'w:1', label: 'w1', run: async () => {
          if (failOnce) {
            failOnce = false;
            throw new Error('the model was busy');
          }
          order.push('w1');
          this.made.add('w1');
        } }];
      },
    };
    addProducer(wanted);
    // It fails once and would then be skipped for the rest of the run.
    requestGeneration();
    await settle();
    expect(order).toEqual([]);
    const slow = producer(['s1', 's2', 's3'], (name) => {
      order.push(name);
      if (name === 's1') hurry('Wanted', 'w:');
    });
    slow.group = 'Slow';
    addProducer(slow);
    requestGeneration();
    await settle();
    await settle();
    expect(order).toEqual(['s1', 'w1', 's2', 's3']);
  });
});
