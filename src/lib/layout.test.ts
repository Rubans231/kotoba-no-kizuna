import { describe, expect, it } from 'vitest';
import { DEFAULT_HOME, addWidget, addable, homeWidgets, moveBefore, navFor, orderedTabs, placeOf, resize, shift, widgetOfTab } from './layout';

const ui = { navOrder: [] as string[], navPlace: {} as Record<string, 'main' | 'more' | 'off'>, home: null };

describe('navFor', () => {
  it('is the old sidebar by default', () => {
    const nav = navFor(ui, false);
    expect(nav.main).toEqual(['home', 'add', 'browse', 'stats', 'chat', 'headmaster', 'subjects', 'lecture', 'homework', 'stories', 'world', 'gacha', 'shop', 'settings']);
    expect(nav.more).toEqual(['collection', 'abilities', 'studio', 'archive', 'sandbox']);
    expect(navFor(ui, true).more[0]).toBe('commissions');
  });

  it('never loses the pages that get the player around', () => {
    const off = { ...ui, navPlace: { home: 'off', settings: 'off', shop: 'off' } as const };
    const nav = navFor(off, false);
    expect(nav.main).toContain('home');
    expect(nav.main).toContain('settings');
    expect(nav.main).not.toContain('shop');
    expect(placeOf(off, 'shop', false)).toBe('off');
  });

  it('follows the order and places of the player, and keeps pages added later', () => {
    const custom = { ...ui, navOrder: ['shop', 'bogus', 'home', 'shop'], navPlace: { shop: 'more' as const } };
    expect(orderedTabs(custom).slice(0, 3)).toEqual(['shop', 'home', 'add']);
    expect(orderedTabs(custom)).toHaveLength(22);
    const nav = navFor(custom, false);
    expect(nav.more[0]).toBe('shop');
    expect(nav.main[0]).toBe('home');
  });
});

describe('moving', () => {
  it('moves before another, or to the end', () => {
    expect(moveBefore(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveBefore(['a', 'b', 'c'], 'a', null)).toEqual(['b', 'c', 'a']);
    expect(moveBefore(['a', 'b', 'c'], 'a', 'zzz')).toEqual(['b', 'c', 'a']);
  });
  it('shifts one place, and stops at the ends', () => {
    expect(shift(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(shift(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(shift(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
  });
});

describe('home widgets', () => {
  it('is the old home page by default', () => {
    expect(homeWidgets(ui).map((w) => w.id)).toEqual(['welcome', 'today', 'heatmap', 'decks', 'incomplete']);
  });

  it('drops widgets that do not exist and repeats', () => {
    const list = [{ id: 'today', cols: 2 as const, tall: false }, { id: 'nonsense', cols: 2 as const, tall: false }, { id: 'today', cols: 4 as const, tall: false }, { id: 'page:home', cols: 4 as const, tall: false }];
    expect(homeWidgets({ home: list }).map((w) => w.id)).toEqual(['today']);
  });

  it('adds a page once, where asked', () => {
    const added = addWidget(DEFAULT_HOME, 'page:stats', 'today');
    expect(added.map((w) => w.id).slice(0, 3)).toEqual(['welcome', 'page:stats', 'today']);
    expect(addWidget(added, 'page:stats')).toBe(added);
    expect(addWidget(DEFAULT_HOME, 'page:settings')).toBe(DEFAULT_HOME);
    expect(addable(added)).not.toContain('page:stats');
    expect(addable(DEFAULT_HOME)).toContain('companion');
  });

  it('knows which pages can be widgets', () => {
    expect(widgetOfTab('stats')).toBe('page:stats');
    expect(widgetOfTab('chat')).toBe('companion');
    expect(widgetOfTab('settings')).toBeNull();
    expect(widgetOfTab('home')).toBeNull();
  });

  it('resizes within one to four columns', () => {
    expect(resize([{ id: 'today', cols: 4, tall: false }], 'today', 1)[0].cols).toBe(4);
    expect(resize([{ id: 'today', cols: 1, tall: false }], 'today', -1)[0].cols).toBe(1);
    expect(resize([{ id: 'today', cols: 2, tall: false }], 'today', -1)[0].cols).toBe(1);
  });
});
