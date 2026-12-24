import { describe, expect, it } from 'vitest';
import { isTrusted, languageMode, pickCast } from './casting';

describe('where facts may come from', () => {
  it('trusts references, universities and governments, not just anyone', () => {
    for (const url of ['https://en.wikipedia.org/wiki/Amoeba', 'https://www.britannica.com/science/amoeba', 'https://biology.stanford.edu/x', 'https://www.nasa.gov/a', 'https://www.japan-guide.com/e/e2062.html', 'https://www.mext.go.jp/', 'https://openstax.org/books'])
      expect(isTrusted(url), url).toBe(true);
    for (const url of ['https://some-blog.example/amoeba', 'https://wikipedia.org.evil.com/x', 'https://notwikipedia.org/', 'not a url', 'https://reddit.com/r/biology'])
      expect(isTrusted(url), url).toBe(false);
  });
});

describe('her kind of story, for a language', () => {
  it('follows who she is', () => {
    expect(languageMode({ archetype: 'historian', personality: 'Calm, loves old temples and tea ceremony.', specialty: 'Classical Japanese' })).toBe('culture');
    expect(languageMode({ archetype: 'big_sister', personality: 'Loud, affectionate, a little chaotic. Treats the player like a sibling.', specialty: 'Slang & Internet Culture' })).toBe('personal');
    expect(languageMode({ archetype: 'idol', personality: 'Bubbly and playful.', specialty: 'Pop songs' })).toBe('personal');
  });
});

describe('who tells the next story', () => {
  const people = ['rin', 'aoi', 'mika'].map((characterId) => ({ characterId }));
  it('goes round: whoever has told the fewest, with whoever she has shared the fewest', () => {
    expect(pickCast(people, []).map((p) => p.characterId)).toEqual(['rin', 'aoi']);
    const told = [{ host: 'rin', cast: ['rin', 'aoi'] }, { host: 'aoi', cast: ['aoi', 'rin'] }];
    expect(pickCast(people, told).map((p) => p.characterId)).toEqual(['mika', 'rin']);
    // Older stories have no host: the first of the cast told it.
    expect(pickCast(people, [{ cast: ['rin'] }, { cast: ['aoi'] }]).map((p) => p.characterId)[0]).toBe('mika');
  });
  it('lets the player ask someone, and tells alone when there is nobody else', () => {
    expect(pickCast(people, [], 'mika')[0].characterId).toBe('mika');
    expect(pickCast([{ characterId: 'rin' }], [])).toEqual([{ characterId: 'rin' }]);
    expect(pickCast([], [])).toEqual([]);
  });
});
