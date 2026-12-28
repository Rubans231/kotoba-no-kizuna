import { describe, expect, it } from 'vitest';
import { isTrusted, languageMode, pickCast, castMember, speakers } from './casting';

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

describe('who says a line', () => {
  const two = [{ id: 'proc_7f3a', name: 'Miyabi-chan (みやびちゃん)' }, { id: 'proc_91bc', name: 'Miyabi-sensei (雅先生)' }];
  const [chan, sensei] = two.map((c) => c.id);

  it('is found however the model writes them', () => {
    for (const name of ['proc_7f3a', 'Miyabi-chan (みやびちゃん)', 'Miyabi-chan', 'miyabi_chan', 'MIYABI CHAN', 'みやびちゃん', 'みやび', 'cast 1', 'host']) expect(castMember(name, two), name).toBe(chan);
    for (const name of ['proc_91bc', 'Miyabi-sensei', 'miyabi sensei', '雅先生', '雅', 'Guest']) expect(castMember(name, two), name).toBe(sensei);
    const plain = [{ id: 'aoi_grammar', name: 'Aoi' }, { id: 'x', name: 'Haruka Mori' }];
    for (const name of ['Aoi', 'aoi-san', 'Aoi (happy)', 'Aoi_Grammar']) expect(castMember(name, plain), name).toBe('aoi_grammar');
    for (const name of ['Haruka', 'haruka mori', 'Haruka-chan']) expect(castMember(name, plain), name).toBe('x');
  });

  it('is not one of them for the narrator, a stranger, or someone of theirs', () => {
    for (const name of ['narrator', 'Narration', 'ナレーター', '旁白', '', 'a passing teacher', "Miyabi-chan's mother"]) expect(castMember(name, two), name).toBeNull();
  });

  it('is one of two with the same name rather than neither', () => {
    expect(castMember('Miyabi', two)).toBe(chan);
  });

  it('takes a name nobody has for the one who was never named, if they talk', () => {
    const cast = [{ id: 'aoi', name: 'Aoi' }, { id: 'rin', name: 'Rin' }];
    expect(Object.fromEntries(speakers(['Aoi', 'リン', 'Aoi', 'リン', 'narrator'], cast))).toEqual({ Aoi: 'aoi', リン: 'rin' });
    // In passing, or with everyone there already: the narrator's.
    expect(speakers(['Aoi', 'a waiter'], cast).get('a waiter')).toBeUndefined();
    expect(speakers(['Aoi', 'Rin', 'a waiter', 'a waiter'], cast).get('a waiter')).toBeUndefined();
    expect(Object.fromEntries(speakers(['アオイ', 'リン'], cast))).toEqual({ アオイ: 'aoi', リン: 'rin' });
  });
});
