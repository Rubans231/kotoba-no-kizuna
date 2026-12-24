import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const { briefFeeling } = await import('./player');

describe('a line\'s feeling', () => {
  it('is a few words, so that her voice stays hers', () => {
    expect(briefFeeling('Very drunk, giggling, slurring.')).toBe('Feeling: Very drunk, giggling, slurring.');
    expect(briefFeeling('Sounding happy.')).toBe('Feeling: happy.');
    expect(briefFeeling('Teasing and playful, with a sly smile in the voice and a little wink at the end. Slowly.')).toBe('Feeling: Teasing and playful.');
    expect(briefFeeling('')).toBe('');
  });
});
