import { describe, expect, it } from 'vitest';
import { overlap } from './overlap';

describe('how much wording is shared', () => {
  it('all of it when quoted, with other punctuation or width', () => {
    expect(overlap('日本人ならどうやって断れるんですか', '日本人ならどうやって断れるんですか？')).toBe(1);
    expect(overlap('refraction is light bouncing', 'So, Refraction is light bouncing off a mirror?')).toBe(1);
  });

  it('none between unrelated messages (a correction of another message)', () => {
    expect(overlap('日本人ならどうやって断れるんですか', '例えば？')).toBe(0);
    expect(overlap('日本人のやり方で、どうやって断れますか', '例えば？')).toBe(0);
  });

  it('some for the same form in a new sentence', () => {
    expect(overlap('私は学生です', '兄は先生です')).toBeGreaterThan(0.2);
  });

  it('nothing to compare in punctuation alone', () => {
    expect(overlap('？', 'anything')).toBe(0);
  });
});
