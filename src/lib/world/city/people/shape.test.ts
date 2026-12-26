import { describe, expect, it } from 'vitest';
import { ONCE_MORE, askInShape, plainWords } from './shape';

const read = (raw: unknown) => (raw && typeof raw === 'object' && typeof (raw as { say?: unknown }).say === 'string' ? { say: (raw as { say: string }).say } : null);
const plain = (text: string) => ({ say: text });

describe('a reply in its shape', () => {
  it('takes the JSON when it is there', async () => {
    expect(await askInShape(async () => '{"say": "こんにちは"}', read, plain)).toEqual({ say: 'こんにちは' });
  });

  it('asks once more when the model just talks, and takes the shaped answer', async () => {
    const asked: (string | null)[] = [];
    const replies = ['あ、そうなんだ！', '{"say": "あ、そうなんだ！"}'];
    const got = await askInShape(async (again) => (asked.push(again), replies[asked.length - 1]), read, plain);
    expect(got).toEqual({ say: 'あ、そうなんだ！' });
    expect(asked).toEqual([null, ONCE_MORE]);
  });

  it('takes its plain words at last, never an error', async () => {
    expect(await askInShape(async () => 'あ、そうなんだ！', read, plain)).toEqual({ say: 'あ、そうなんだ！' });
    expect(plainWords('```\n「いいよ」\n```')).toBe('いいよ');
    expect(plainWords('{"say": broken')).toBeNull();
  });
});
