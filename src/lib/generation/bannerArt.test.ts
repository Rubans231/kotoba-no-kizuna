import { describe, expect, it } from 'vitest';
import { EVENTS } from '../../data/calendar';
import { inOrder } from './bannerArt';

describe('banner backgrounds', () => {
  it('draws the event on now first, then the next, each once', () => {
    const list = inOrder(new Date(2026, 6, 10));
    expect(list.map((e) => e.id).slice(0, 2)).toEqual(['tanabata', 'summer-matsuri']);
    expect(list).toHaveLength(EVENTS.length);
    expect(new Set(list.map((e) => e.id)).size).toBe(EVENTS.length);
  });
});
