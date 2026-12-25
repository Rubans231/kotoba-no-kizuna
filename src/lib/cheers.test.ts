import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
const { ReviewCheers, cheerPrompt, cleanCheers, greetingFor, CHEER_MOMENTS } = await import('./cheers');

const run = (ratings: number[]) => {
  const tracker = new ReviewCheers();
  return ratings.map((r) => tracker.rated(r));
};

describe('when she pops in during reviews', () => {
  it('after five right in a row, then every ten more', () => {
    const said = run(Array(25).fill(3));
    expect(said.map((m, i) => (m ? i + 1 : 0)).filter(Boolean)).toEqual([5, 15, 25]);
    expect(said.filter(Boolean).every((m) => m === 'review_streak')).toBe(true);
  });

  it('after three misses out of four, to lift them up, and not again at once', () => {
    expect(run([3, 3, 3, 3, 3, 3, 1, 1, 3, 1])).toEqual([null, null, null, null, 'review_streak', null, null, null, null, null]);
    // Missing on and on: again, but at least six answers later.
    const rough = run([3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    const at = rough.map((m, i) => (m === 'review_struggle' ? i : -1)).filter((i) => i >= 0);
    expect(at).toEqual([3, 9]);
    expect(run([1, 1, 1])).toEqual([null, null, 'review_struggle']);
  });

  it('greets by the hour', () => {
    expect([3, 8, 14, 20, 23].map(greetingFor)).toEqual(['greet_night', 'greet_morning', 'greet_day', 'greet_evening', 'greet_night']);
  });
});

describe('her lines', () => {
  it('are asked for in her own personality, for every moment', () => {
    const prompt = cheerPrompt({ displayName: 'Rin', personality: 'Teasing, loud.', speechStyle: 'Slang.' });
    expect(prompt).toContain('Teasing, loud.');
    for (const moment of CHEER_MOMENTS) expect(prompt).toContain(moment);
  });

  it('are cleaned: short and different; nothing if a moment is missing', () => {
    const draft = Object.fromEntries(CHEER_MOMENTS.map((m) => [m, ['"Go!"', 'Go!', 'x'.repeat(120)]]));
    expect(cleanCheers(draft)?.review_start).toEqual(['Go!']);
    expect(cleanCheers({ greet_morning: ['Hi'] })).toBeNull();
  });
});
