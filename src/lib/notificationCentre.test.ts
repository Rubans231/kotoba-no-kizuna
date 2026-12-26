import { describe, expect, it } from 'vitest';
import {
  MAX_BANNERS,
  bannerMs,
  bannersOf,
  capHistory,
  clearAll,
  endBanner,
  markAllRead,
  receive,
  relativeTime,
  swipeDismisses,
  swipeStarts,
  unreadCount,
  workProgress,
} from './notificationCentre';
import type { Kept } from './notificationCentre';

const ids = (list: { id: string }[]) => list.map((n) => n.id);
const kept = (id: string, more: Partial<Kept> = {}): Kept => ({ id, kind: 'done', at: 0, read: true, banner: false, ...more });

describe('receive', () => {
  it('comes in as an unread banner, newest last', () => {
    const list = receive([kept('a')], { id: 'b', kind: 'done' }, 100);
    expect(ids(list)).toEqual(['a', 'b']);
    expect(list[1]).toMatchObject({ at: 100, read: false, banner: true });
  });

  it('replaces one with the same ID, as news again', () => {
    const list = receive([kept('a', { at: 5 }), kept('b')], { id: 'a', kind: 'error' }, 100);
    expect(ids(list)).toEqual(['b', 'a']);
    expect(list[1]).toMatchObject({ kind: 'error', at: 100, read: false, banner: true });
  });

  it('updates work going on in place, without a banner or anything unread', () => {
    const list = [kept('bar', { progress: 0.1, at: 5 }), kept('b')];
    const next = receive(list, { id: 'bar', kind: 'message', progress: 0.5 }, 100);
    expect(ids(next)).toEqual(['bar', 'b']);
    expect(next[0]).toMatchObject({ progress: 0.5, at: 5, read: true, banner: false });
  });

  it(`shows at most ${MAX_BANNERS} banners; older ones go under the bell`, () => {
    let list: Kept[] = [];
    for (const id of ['a', 'b', 'c', 'd']) list = receive(list, { id, kind: 'done' }, 1);
    expect(ids(bannersOf(list))).toEqual(['d', 'c', 'b']);
    expect(list[0]).toMatchObject({ banner: false, read: false });
    // The time of the newest ends: the older one does not come back.
    list = endBanner(list, 'd');
    expect(ids(bannersOf(list))).toEqual(['c', 'b']);
  });
});

describe('capHistory', () => {
  it('drops the oldest read ones first, never work going on or unread ones', () => {
    const list = [kept('work', { kind: 'work' }), kept('old'), kept('unread', { read: false }), kept('new')];
    expect(ids(capHistory(list, 3))).toEqual(['work', 'unread', 'new']);
    expect(ids(capHistory(list, 1))).toEqual(['work', 'unread']);
  });

  it('drops unread ones past the hard cap, oldest first', () => {
    const list = [kept('a', { read: false }), kept('bar', { progress: 0 }), kept('b', { read: false }), kept('c', { read: false })];
    expect(ids(capHistory(list, 1, 2))).toEqual(['bar', 'c']);
  });

  it('leaves a short list as it is', () => {
    const list = [kept('a')];
    expect(capHistory(list, 2)).toBe(list);
  });
});

describe('read and cleared', () => {
  it('counts the unread ones', () => {
    expect(unreadCount([kept('a', { read: false }), kept('b'), kept('c', { read: false })])).toBe(2);
  });

  it('marks all read and ends the banners, the same list when nothing changes', () => {
    const list = markAllRead([kept('a', { read: false, banner: true }), kept('b')]);
    expect(list.every((n) => n.read && !n.banner)).toBe(true);
    expect(markAllRead(list)).toBe(list);
  });

  it('clears everything but the work going on', () => {
    expect(ids(clearAll([kept('a'), kept('work', { kind: 'work' }), kept('bar', { progress: 0.3 }), kept('b', { read: false })]))).toEqual(['work', 'bar']);
  });
});

describe('bannerMs', () => {
  it('is longer with an action, and longest for an error', () => {
    expect(bannerMs({ kind: 'done' })).toBeLessThan(bannerMs({ kind: 'done', action: {} }));
    expect(bannerMs({ kind: 'done', action: {} })).toBeLessThan(bannerMs({ kind: 'error' }));
  });
});

describe('relativeTime', () => {
  const min = 60_000;
  it('says how long ago', () => {
    expect(relativeTime(0, 30_000)).toBe('now');
    expect(relativeTime(0, 2 * min + 5)).toBe('2 min ago');
    expect(relativeTime(0, 3 * 60 * min)).toBe('3 h ago');
    expect(relativeTime(0, 25 * 60 * min)).toBe('yesterday');
    expect(relativeTime(0, 4 * 24 * 60 * min)).toBe('4 days ago');
  });

  it('says now for a clock that went back', () => {
    expect(relativeTime(100, 0)).toBe('now');
  });
});

describe('swipes', () => {
  it('start sideways, not while scrolling or for a small move', () => {
    expect(swipeStarts(12, 3)).toBe(true);
    expect(swipeStarts(-12, 3)).toBe(true);
    expect(swipeStarts(4, 0)).toBe(false);
    expect(swipeStarts(12, 20)).toBe(false);
  });

  it('dismiss past a third of the card, at least 80px', () => {
    expect(swipeDismisses(130, 360)).toBe(true);
    expect(swipeDismisses(-130, 360)).toBe(true);
    expect(swipeDismisses(100, 360)).toBe(false);
    expect(swipeDismisses(70, 150)).toBe(false);
    expect(swipeDismisses(80, 150)).toBe(true);
  });
});

describe('workProgress', () => {
  it('is the average of the work that says how far it is', () => {
    expect(workProgress([{ kind: 'work', progress: 0.2 }, { kind: 'work' }, { kind: 'message', progress: 0.6 }, { kind: 'done' }])).toBeCloseTo(0.4);
  });

  it('is null for work that does not say, undefined for none', () => {
    expect(workProgress([{ kind: 'work' }])).toBeNull();
    expect(workProgress([{ kind: 'done' }])).toBeUndefined();
  });
});
