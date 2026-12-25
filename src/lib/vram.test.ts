import { describe, expect, it, vi } from 'vitest';
import type { CatalogModel, FoundModel } from '../core/types/models';
import type { EngineStatus } from '../core/types/engine';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
const { lighterModel, placementNotice, PlacementWatch, shortName } = await import('./vram');

const GB = 1024;
const found = (name: string, gb: number): FoundModel => ({ path: `/models/${name}`, name, engine: 'llm', sizeMb: gb * GB });
const catalog = (name: string, gb: number): CatalogModel => ({ id: name, engine: 'llm', name, repo: '', commit: '', file: `${name}.gguf`, bytes: gb * GB * 1_048_576, sha256: '' });

describe('a lighter model', () => {
  it('the largest that fits the card, lighter than the one in use', () => {
    const pick = lighterModel(16 * GB, 12 * GB, [found('big', 16), found('mid', 7), found('small', 3)], []);
    expect(pick?.name).toBe('mid');
    expect(pick?.path).toBe('/models/mid');
  });

  it('one already here over one to download of about the same size; a download if nothing here fits', () => {
    expect(lighterModel(16 * GB, 12 * GB, [found('here', 7)], [catalog('there', 7.5)])?.name).toBe('here');
    const pick = lighterModel(16 * GB, 12 * GB, [found('big', 16)], [catalog('gemma-4-12b', 8), catalog('gemma-4-26b', 17)]);
    expect(pick).toMatchObject({ name: 'gemma-4-12b', path: null });
  });

  it('nothing when nothing fits or is lighter', () => {
    expect(lighterModel(3 * GB, 4 * GB, [found('tiny', 3)], [])).toBeNull();
  });
});

describe('what the player is told', () => {
  const status = (placement: EngineStatus['placement']): EngineStatus => ({ engine: 'llm', state: 'running', busy: false, problem: null, placement, gpuLayers: 30, layers: 48, memoryMb: 17000 });

  it('split: how much is on the card, and that it is slower', () => {
    expect(placementNotice(status('partial'))?.text).toBe('30 of its 48 layers are on the card, the rest on the processor: replies are slower.');
  });

  it('on the processor: much slower; on the card: nothing', () => {
    expect(placementNotice(status('cpu'))?.text).toContain('much slower');
    expect(placementNotice(status('card'))).toBeNull();
  });
});

describe('telling the player once, not with every chat', () => {
  const status = (placement: EngineStatus['placement'], state: EngineStatus['state'] = 'running'): EngineStatus => ({ engine: 'llm', state, busy: false, problem: null, placement, gpuLayers: 30, layers: 48, memoryMb: 17000 });
  const setup = () => {
    const stored = new Map<string, string>();
    const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) };
    const timers: (() => void)[] = [];
    const later = (run: () => void) => (timers.push(run), 0 as unknown as ReturnType<typeof setTimeout>);
    let day = '2026-12-25';
    return { storage, timers, later, setDay: (d: string) => (day = d), today: () => day };
  };

  it('warns about a model once a day, however often it restarts split', () => {
    const s = setup();
    const watch = new PlacementWatch(s.storage, s.today, s.later);
    const says = [status('partial'), status('partial', 'starting'), status('partial'), status('partial')].map((st) => watch.seen('big.gguf', st, () => {}));
    expect(says).toEqual(['warn', null, null, null]);
    // Remembered across a restart of the app.
    expect(new PlacementWatch(s.storage, s.today, s.later).seen('big.gguf', status('partial'), () => {})).toBeNull();
    s.setDay('2026-12-26');
    expect(watch.seen('big.gguf', status('partial'), () => {})).toBe('warn');
  });

  it('says "back on the card" only once it has stayed there, and not again for a flip that day', () => {
    const s = setup();
    const watch = new PlacementWatch(s.storage, s.today, s.later);
    let back = 0;
    watch.seen('big.gguf', status('partial'), () => back++);
    watch.seen('big.gguf', status('card'), () => back++);
    // A restart split again before the minute is up: nothing.
    watch.seen('big.gguf', status('partial'), () => back++);
    expect(back).toBe(0);
    watch.seen('big.gguf', status('card'), () => back++);
    s.timers.at(-1)!();
    expect(back).toBe(1);
    expect(watch.seen('big.gguf', status('partial'), () => back++)).toBeNull();
  });

  it('another model is news again', () => {
    const s = setup();
    const watch = new PlacementWatch(s.storage, s.today, s.later);
    expect(watch.seen('big.gguf', status('partial'), () => {})).toBe('warn');
    expect(watch.seen('other.gguf', status('cpu'), () => {})).toBe('warn');
  });

  it('keeps a button short', () => {
    expect(shortName('Gemma-4-E4B-Uncensored-HauhauCS-Aggressive-Q8_K_P.gguf')).toBe('Gemma-4-E4B-Uncensored-Ha…');
    expect(shortName('gemma-4-12b.gguf')).toBe('gemma-4-12b');
  });
});
