import { describe, expect, it } from 'vitest';
import { DEFAULT_VIDEO, clipKey, clipPrompt, clipSeconds, mergeVideo } from './video';

describe('video', () => {
  it('keeps a clip under a key of its character', () => {
    expect(clipKey('rin_slang')).toBe('video:rin_slang');
  });
  it('is off and five seconds by default, and takes only what is valid from a save', () => {
    expect(DEFAULT_VIDEO).toEqual({ enabled: false, seconds: 5, voice: false });
    expect(mergeVideo(undefined)).toEqual(DEFAULT_VIDEO);
    expect(mergeVideo({ enabled: true, seconds: 8 })).toEqual({ enabled: true, seconds: 8, voice: false });
    expect(mergeVideo({ enabled: true, seconds: 99 })).toEqual({ enabled: true, seconds: 5, voice: false });
    expect(mergeVideo({ voice: true }).voice).toBe(true);
  });
  it('is as long as the line it follows, within limits', () => {
    expect(clipSeconds(5, null)).toBe(5);
    expect(clipSeconds(5, 2)).toBe(5);
    expect(clipSeconds(5, 6.2)).toBe(7);
    expect(clipSeconds(5, 30)).toBe(10);
  });
  it('asks for movement that keeps her the same', () => {
    const p = clipPrompt({ displayName: 'Rin', personality: 'Loud and cheeky. Teases.' });
    expect(p).toContain('anime style');
    expect(p).toContain('loud and cheeky');
    expect(p).toContain('the same character');
    expect(clipPrompt({ displayName: 'Rin', personality: '' }, 1)).not.toBe(clipPrompt({ displayName: 'Rin', personality: '' }, 0));
  });
});
