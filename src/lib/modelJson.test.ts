import { describe, expect, it } from 'vitest';
import { parseModelJson } from './modelJson';

describe("a model's JSON", () => {
  it('reads it plain or fenced', () => {
    expect(parseModelJson('{"a": 1}')).toEqual({ a: 1 });
    expect(parseModelJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it('finds it among words', () => {
    expect(parseModelJson('Sure! Here is the story:\n{"title": "x"}\nEnjoy.')).toEqual({ title: 'x' });
  });

  it('repairs a reply cut off mid-way, or with a stray comma', () => {
    const cut = '{"title": "The Blob", "scenes": [{"place": "lab", "beats": [{"who": "aoi", "say": "Look!"}, {"who": "rin", "say": "It mov';
    const story = parseModelJson<{ title: string; scenes: { beats: { say: string }[] }[] }>(cut);
    expect(story.title).toBe('The Blob');
    expect(story.scenes[0].beats[0].say).toBe('Look!');
    expect(parseModelJson('{"a": [1, 2,], "b": 3,}')).toEqual({ a: [1, 2], b: 3 });
  });

  it('still refuses what is not JSON at all', () => {
    expect(() => parseModelJson('I cannot write that.')).toThrow();
  });
});
