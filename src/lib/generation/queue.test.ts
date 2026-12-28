import { beforeEach, describe, expect, it, vi } from 'vitest';

type Notified = { id: string; title: string; action?: { label: string; run: () => void } };
const notified = new Map<string, Notified>();
const log: string[] = [];
const repaired = vi.fn(async (_command: string) => {});
vi.mock('@tauri-apps/api/core', () => ({ invoke: (command: string) => repaired(command) }));
vi.mock('../engines', () => ({ reconfigureEngines: async () => {} }));
const state = { settings: { generationPaused: false, autoFix: false, notifications: true, generationOrder: [] as string[] }, generation: {} as Record<string, unknown> };
vi.mock('../../store/useBoundStore', () => ({
  useBoundStore: {
    getState: () => ({
      ...state,
      patchGeneration: (p: object) => Object.assign(state.generation, p),
      addLog: (_: string, message: string) => log.push(message),
      addNotification: (n: Notified) => notified.set(n.id, n),
      dismissNotification: (id: string) => notified.delete(id),
    }),
  },
}));
vi.mock('../settings', () => ({
  changeSettings: (patch: object) => Object.assign(state.settings, patch),
}));
const { addProducer, changeOrder, countMissing, hurry, makeNext, pauseGeneration, queued, requestGeneration, resumeGeneration } = await import('./queue');

/** A producer of `names` that remembers what it made, as a real one does on disk. */
function producer(names: string[], onRun: (name: string) => void = () => {}) {
  const made = new Set<string>();
  return {
    made,
    group: `Test ${names[0]}`,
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
    state.settings.generationOrder = [];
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

  it('goes on with the next step of a thing as soon as one is made, and ends when there is none', async () => {
    // As a story is made: what comes next is only known once this is done.
    let step = 0;
    const ran: number[] = [];
    addProducer({ group: 'Steps', available: () => true, missing: () => (step < 4 ? [{ key: `step:${step}`, label: 'A step', run: async () => void ran.push(step++) }] : []) });
    requestGeneration();
    await settle();
    expect(ran).toEqual([0, 1, 2, 3]);
    expect(state.generation.running).toBe(false);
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

  it("makes what the player puts first, and keeps their order of the groups", async () => {
    const order: string[] = [];
    const first = { ...producer(['o1', 'o2', 'o3'], (name) => {
      order.push(name);
      // While the first is made: an item of the last group next, and the middle group before this one.
      if (name !== 'o1') return;
      changeOrder(['Ours', 'Middle', 'Last'], 'Middle', -1);
      makeNext('l2');
    }), group: 'Ours' };
    const middle = { ...producer(['m1'], (name) => order.push(name)), group: 'Middle' };
    const last = { ...producer(['l1', 'l2'], (name) => order.push(name)), group: 'Last' };
    for (const p of [first, middle, last]) addProducer(p);
    pauseGeneration();
    // Paused, what is put next waits too, and is shown first.
    makeNext('l2');
    expect((await queued()).find((g) => g.group === 'Last')?.items.map((i) => [i.key, i.state])).toEqual([['l2', 'next'], ['l1', 'waiting']]);
    makeNext('o1');
    const before = (await queued()).filter((g) => ['Ours', 'Middle', 'Last'].includes(g.group));
    expect(before.map((g) => [g.group, g.items.map((i) => i.key)])).toEqual([['Ours', ['o1', 'o2', 'o3']], ['Middle', ['m1']], ['Last', ['l2', 'l1']]]);
    resumeGeneration();
    for (let i = 0; i < 6; i++) await settle();
    expect(order).toEqual(['o1', 'l2', 'm1', 'o2', 'o3', 'l1']);
    expect(state.settings.generationOrder.indexOf('Middle')).toBeLessThan(state.settings.generationOrder.indexOf('Ours'));
  });

  it('shows what failed, and why, and tries it again when asked', async () => {
    let fail = true;
    const odd = { ...producer(['f1'], () => {
      if (fail) throw new Error('out of memory');
    }), group: 'Odd' };
    addProducer(odd);
    requestGeneration();
    await settle();
    const shown = async () => (await queued()).find((g) => g.group === 'Odd')?.items;
    expect(await shown()).toEqual([{ key: 'f1', label: 'f1', state: { failed: 'out of memory' } }]);
    fail = false;
    makeNext('f1');
    await settle();
    expect(await shown()).toBeUndefined();
  });

  describe("when ComfyUI can't start for want of its packages", () => {
    const BROKEN = "Couldn't start /home/me/comfy/.venv/bin/python: it stopped while starting. ComfyUI was updated but its Python packages weren't: comfy_aimdo is missing.";
    let broken = true;
    let tries = 0;
    /** Three pictures that need ComfyUI, and after them something that doesn't. */
    const pictures = (prefix: string) => producer([`${prefix}1`, `${prefix}2`, `${prefix}3`], () => {
      tries++;
      if (broken) throw new Error(BROKEN);
    });

    beforeEach(() => {
      broken = true;
      tries = 0;
      notified.clear();
      log.length = 0;
      state.settings.autoFix = false;
      repaired.mockReset().mockImplementation(async () => void (broken = false));
    });

    it('says so, with the repair, and does it all once repaired', async () => {
      const drawn = pictures('p');
      const written = producer(['diary']);
      addProducer(drawn);
      addProducer(written);
      requestGeneration();
      await settle();
      // Not tried three times, and not forgotten because the diary went well.
      expect(tries).toBe(1);
      expect([...written.made]).toEqual(['diary']);
      expect(state.generation.error).toContain('p1: ');
      expect(log.some((line) => line.includes('p1 failed'))).toBe(true);
      const offer = notified.get('fix:comfyui-packages');
      expect(offer?.action?.label).toBe('Repair ComfyUI');
      offer?.action?.run();
      await settle();
      await settle();
      expect(repaired).toHaveBeenCalledWith('repair_comfyui');
      expect([...drawn.made]).toEqual(['p1', 'p2', 'p3']);
      expect(String(state.generation.error)).not.toContain('ComfyUI');
      expect(notified.size).toBe(0);
    });

    it('repairs it by itself when that is allowed, once', async () => {
      state.settings.autoFix = true;
      repaired.mockImplementation(async () => {});
      addProducer(pictures('q'));
      requestGeneration();
      for (let i = 0; i < 6; i++) await settle();
      // It didn't help: the player is asked, instead of trying for ever.
      expect(repaired).toHaveBeenCalledTimes(1);
      expect(notified.get('fix:comfyui-packages')?.action?.label).toBe('Repair ComfyUI');
      // Repaired from elsewhere (the Studio): this goes on too.
      const { fixFor, runFix } = await import('../recover');
      broken = false;
      await runFix(fixFor(BROKEN)!);
      await settle();
      await settle();
      expect(tries).toBe(5);
    });
  });
});
