import { describe, expect, it } from 'vitest';
import { describeAttachments, fitWithin, frameTimes, kindOf, MAX_TEXT_CHARS, textForFile } from './media';

describe('media', () => {
  it('tells what a file is', () => {
    expect(kindOf('a.png', 'image/png')).toBe('image');
    expect(kindOf('a.mp3', 'audio/mpeg')).toBe('audio');
    expect(kindOf('a.mp4', 'video/mp4')).toBe('video');
    expect(kindOf('notes.md', '')).toBe('text');
    expect(kindOf('data.json', 'application/json')).toBe('text');
    expect(kindOf('a.exe', 'application/octet-stream')).toBeNull();
  });

  it('scales down, keeping the proportions, and never up', () => {
    expect(fitWithin(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
    expect(fitWithin(300, 200, 1000)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(0, 0, 100)).toEqual({ width: 1, height: 1 });
  });

  it('looks at a video evenly, not at its edges', () => {
    expect(frameTimes(8, 4)).toEqual([1, 3, 5, 7]);
    expect(frameTimes(NaN)).toEqual([0]);
  });

  it('tells the model what was shared', () => {
    expect(describeAttachments(undefined)).toBe('');
    expect(describeAttachments([{ kind: 'image', name: 'cat.jpg' }, { kind: 'image', name: 'dog.jpg' }, { kind: 'text', name: 'a.txt' }])).toBe(
      '(The player shared pictures "cat.jpg", "dog.jpg" and file "a.txt".)',
    );
  });

  it('cuts long files and says so', () => {
    const text = textForFile('big.txt', 'x'.repeat(MAX_TEXT_CHARS + 50));
    expect(text).toContain('50 more characters');
    expect(textForFile('s.txt', 'hi')).toBe('--- s.txt ---\nhi\n--- end of s.txt ---');
  });
});
