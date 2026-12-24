import { describe, expect, it } from 'vitest';
import { planRestore } from './restore';
import type { Catalog } from '../core/types/models';

const model = (id: string, engine: 'llm' | 'voice' | 'hearing', file: string) => ({ id, engine, name: id, repo: 'r', commit: 'c', file, bytes: 1, sha256: 's' });
const catalog = {
  models: [model('gemma-4-e4b', 'llm', 'gemma-e4b.gguf'), model('tts-17', 'voice', 'tts-17.gguf'), model('asr', 'hearing', 'asr.gguf')],
  presets: [{ tier: 'medium', fromMb: 0, llm: 'gemma-4-e4b', context: 1, voice: 'tts-17', hearing: 'asr', art: false }],
  artBytes: 0,
} as unknown as Catalog;

describe('restoring missing models', () => {
  it('downloads again only what is gone, found by file name', () => {
    const chosen = { llm: '/m/llm/gemma-e4b.gguf', voice: '/m/voice/tts-17.gguf', hearing: '/m/hearing/asr.gguf' };
    const plan = planRestore(chosen, { tier: 'medium', art: false, gpu: 'nvidia' }, catalog, new Set(['/m/voice/tts-17.gguf']), false);
    expect(plan.models.map((m) => m.model.id)).toEqual(['tts-17']);
    expect(plan.unknown).toEqual([]);
    expect(plan.art).toBeNull();
  });

  it("can't bring back a model of the player's own, and says so", () => {
    const plan = planRestore({ llm: '/mine/custom.gguf' }, null, catalog, new Set(['/mine/custom.gguf']), false);
    expect(plan.unknown).toEqual([{ engine: 'llm', path: '/mine/custom.gguf' }]);
  });

  it("fills an engine with nothing chosen from the preset, and checks the art if it was chosen", () => {
    const plan = planRestore({}, { tier: 'medium', art: true, gpu: 'nvidia' }, catalog, new Set(), false);
    expect(plan.models.map((m) => m.engine)).toEqual(['llm', 'voice', 'hearing']);
    expect(plan.art).toEqual({ gpu: 'nvidia' });
  });

  it('checks an installed ComfyUI even without a remembered choice', () => {
    expect(planRestore({}, null, catalog, new Set(), true).art).toEqual({ gpu: 'cpu' });
    expect(planRestore({}, null, catalog, new Set(), false)).toEqual({ models: [], unknown: [], art: null });
  });
});
