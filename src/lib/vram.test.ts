import { describe, expect, it, vi } from 'vitest';
import type { CatalogModel, FoundModel } from '../core/types/models';
import type { EngineStatus } from '../core/types/engine';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
const { lighterModel, placementNotice } = await import('./vram');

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
