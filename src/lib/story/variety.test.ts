import { describe, expect, it } from 'vitest';
import type { Beat } from './story';
import { alike, leastTold, withoutTics } from './variety';

const story = (titleMeaning: string, takeaways: string[] = []) => ({ title: 'x', titleMeaning, lesson: '', takeaways: takeaways.map((front) => ({ front, back: front })) });

describe('stories that are not all the same', () => {
  it('take what was told about least', () => {
    expect(leastTold(['a', 'b', 'c'], [])).toBe('a');
    expect(leastTold(['a', 'b', 'c'], ['a', undefined, 'b'])).toBe('c');
    expect(leastTold(['a', 'b', 'c'], ['a', 'b', 'c', 'a'])).toBe('b');
    expect(leastTold(['a', 'b', 'c'], [], 1)).toBe('b');
  });

  it('are told from one another by title and by what they teach', () => {
    const bow = story('The Art of the Bow: O-jigi!', ['お辞儀', '会釈', '敬礼']);
    expect(alike(story('The Art of the Bow: Greetings in Japan'), [bow])).toBe(bow);
    expect(alike(story('Mind Your Head', ['お辞儀', '会釈', '挨拶']), [bow])).toBe(bow);
    expect(alike(story('The Last Train Home', ['終電', '改札']), [bow])).toBeUndefined();
    expect(alike(story('A Story of Japanese Culture'), [story('Japanese Culture and You')])).toBeUndefined();
  });
});

describe('lines that do not all start the same', () => {
  const line = (say: string, who = 'm', more: object = {}): Beat => ({ kind: 'line', who, say, mood: 'neutral', ...more });
  const said = (beats: Beat[]) => withoutTics(beats).map((b) => (b.kind === 'line' ? b.say : ''));

  it('keep an opener once for each speaker', () => {
    expect(said([line('Hontō ni... Rin-san, konnichiwa!'), line('Hontō ni... it is a fine day.'), line('Hontō ni... yes.', 'r')])).toEqual(['Hontō ni... Rin-san, konnichiwa!', 'It is a fine day.', 'Hontō ni... yes.']);
    expect(said([line('本当に…きれいですね。'), line('本当に、寒いです。'), line('もう、行きましょう。')])).toEqual(['本当に…きれいですね。', '寒いです。', 'もう、行きましょう。']);
  });

  it('take it from the reading and the meaning too', () => {
    const [, second] = withoutTics([
      line('本当に…きれい。', 'm', { reading: 'ほんとうに…きれい。', meaning: 'Really... pretty.' }),
      line('本当に…寒いです。', 'm', { reading: 'ほんとうに…さむいです。', meaning: 'Really... it is cold.' }),
    ]);
    expect(second).toMatchObject({ say: '寒いです。', reading: 'さむいです。', meaning: 'It is cold.' });
  });

  it('leave a line that is only that, and ordinary sentences', () => {
    expect(said([line('うん、うん。'), line('うん、だ。')])).toEqual(['うん、うん。', 'うん、だ。']);
    expect(said([line('The station is over there.'), line('The station is closed.')])).toEqual(['The station is over there.', 'The station is closed.']);
  });
});
