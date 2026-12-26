import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(async () => null) }));
const { ReviewCheers, cheerPrompt, cheersOutdated, cleanCheers, greetingFor, CHEER_MOMENTS } = await import('./cheers');
const { genericCheer } = await import('../data/cheerLines');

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
    expect(cleanCheers(draft)?.review_start).toEqual([{ say: 'Go!' }]);
    expect(cleanCheers({ greet_morning: ['Hi'] })).toBeNull();
  });

  it('in a language subject, are asked for in the language at the level, with reading and meaning', () => {
    const prompt = cheerPrompt({ displayName: 'Rin', personality: 'Teasing, loud.', speechStyle: 'Slang.' }, { language: 'zh', level: 'HSK 1' });
    expect(prompt).toContain('Everything she says is in Chinese');
    expect(prompt).toContain('very short and simple');
    expect(prompt).toContain('pinyin with tone marks');
    expect(prompt).toContain('"greet_morning": [{"say": "in Chinese", "reading": "...", "meaning": "in English"}');
    expect(prompt).not.toContain('plain everyday English');
  });

  it('keep their reading and meaning, and are none if they slipped into English', () => {
    const line = { say: '加油！', reading: 'Jiāyóu!', meaning: 'You can do it!' };
    const zh = cleanCheers(Object.fromEntries(CHEER_MOMENTS.map((m) => [m, [line]])), 'zh');
    expect(zh?.review_streak).toEqual([line]);
    const english = Object.fromEntries(CHEER_MOMENTS.map((m) => [m, [{ say: 'Go go go!', meaning: 'Go go go!' }, line]]));
    // Half of it in English: written again.
    expect(cleanCheers(english, 'zh')).toBeNull();
  });

  it('are written again when the language learned changes, or they are from before', () => {
    expect(cheersOutdated(null, '')).toBe(true);
    expect(cheersOutdated({ v: 1 }, '')).toBe(true);
    expect(cheersOutdated({ v: 2, language: '' }, 'ja')).toBe(true);
    expect(cheersOutdated({ v: 2, language: 'ja' }, 'ja')).toBe(false);
    expect(cheersOutdated({ v: 2 }, '')).toBe(false);
  });

  it('until hers are written, anyone\'s stand in, in the language', () => {
    expect(genericCheer('ja', 'review_streak')).toEqual({ say: 'すごい！その調子！', reading: 'すごい！そのちょうし！', meaning: 'Amazing! Keep it up!' });
    expect(genericCheer('', 'review_streak').meaning).toBeUndefined();
    expect(genericCheer('it', 'review_done')).toEqual(genericCheer('en', 'review_done'));
  });
});
