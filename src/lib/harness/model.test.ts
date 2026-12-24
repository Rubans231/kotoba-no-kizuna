import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: async () => 16_384 }));
const { contextFromError, contextTokens, fittingContext } = await import('./model');

describe('the context a request gets', () => {
  it("reads the limit from llama-server's refusal", () => {
    expect(contextFromError(new Error('error: request (12435 tokens) exceeds the available context size (4096 tokens), try increasing it'))).toBe(4096);
    expect(contextFromError('Network error')).toBeNull();
  });

  it('learns it from a refusal and asks once more, sized to it', async () => {
    const sizes: number[] = [];
    const request = async () => {
      const tokens = await contextTokens();
      sizes.push(tokens);
      if (tokens > 4096) throw new Error('request (12435 tokens) exceeds the available context size (4096 tokens)');
      return 'fits';
    };
    expect(await fittingContext(request)).toBe('fits');
    expect(sizes).toEqual([16_384, 4096]);
    expect(await contextTokens()).toBe(4096);
  });

  it('gives up on anything else', async () => {
    await expect(fittingContext(async () => { throw new Error('model not loaded'); })).rejects.toThrow('model not loaded');
  });
});
