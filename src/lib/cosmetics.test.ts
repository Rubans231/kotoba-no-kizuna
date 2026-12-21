import { describe, expect, it } from 'vitest';
import { COSMETICS } from '../data/cosmetics';
import { availability, cardLimit, dailyCosmetics, equipped, monthlyCosmetics, owns, ownedOf, showcaseSlots, whyNotCosmetic } from './cosmetics';

const none = { owned: [] as string[] };
const rich = { gems: 9999, shards: 9999 };

describe('catalog', () => {
  it('has unique ids and a free default for every look', () => {
    expect(new Set(COSMETICS.map((c) => c.id)).size).toBe(COSMETICS.length);
    for (const kind of ['background', 'frame', 'cardStyle', 'title'] as const) {
      expect(COSMETICS.some((c) => c.kind === kind && !c.price)).toBe(true);
    }
  });
  it('makes rotating ones fancy: animated, in shards, or a title', () => {
    for (const c of COSMETICS.filter((c) => c.rotation)) {
      expect(c.price?.currency).toBe('shards');
      expect(c.animated || c.kind === 'title').toBe(true);
    }
  });
});

describe('owning', () => {
  it('owns the free ones and what was bought', () => {
    expect(owns(none, 'dusk')).toBe(true);
    expect(owns(none, 'sakura')).toBe(false);
    expect(owns({ owned: ['sakura'] }, 'sakura')).toBe(true);
    expect(owns(none, 'nonsense')).toBe(false);
    expect(ownedOf({ owned: ['sakura'] }, 'background').map((c) => c.id)).toEqual(['dusk', 'plain', 'sakura']);
  });
  it('falls back to the free look of what is not owned', () => {
    expect(equipped(none, 'background', 'neon-city').id).toBe('dusk');
    expect(equipped(none, 'frame', 'sakura').id).toBe('none');
    expect(equipped({ owned: ['gold'] }, 'frame', 'gold').id).toBe('gold');
  });
});

describe('slots', () => {
  it('start at three showcase slots and four cards, and are bought in order', () => {
    expect(showcaseSlots(none)).toBe(3);
    expect(cardLimit(none)).toBe(4);
    expect(showcaseSlots({ owned: ['showcase-4', 'showcase-5'] })).toBe(5);
    // The sixth without the fifth does not count.
    expect(showcaseSlots({ owned: ['showcase-4', 'showcase-6'] })).toBe(4);
    expect(cardLimit({ owned: ['card-5'] })).toBe(5);
  });
});

describe('whyNotCosmetic', () => {
  const item = (id: string) => COSMETICS.find((c) => c.id === id)!;
  it('says what stands in the way', () => {
    expect(whyNotCosmetic(item('sakura'), none, { gems: 10, shards: 0 })).toBe('Not enough gems');
    expect(whyNotCosmetic(item('sakura'), none, rich)).toBeNull();
    expect(whyNotCosmetic(item('sakura'), { owned: ['sakura'] }, rich)).toBe('You have it');
    expect(whyNotCosmetic(item('dusk'), none, rich)).toBe('Already yours');
    expect(whyNotCosmetic(item('showcase-5'), none, rich)).toMatch(/first/);
  });
});

describe('rotation', () => {
  it('is the same all day and differs between days', () => {
    expect(dailyCosmetics('2026-12-20')).toEqual(dailyCosmetics('2026-12-20'));
    const days = new Set(Array.from({ length: 20 }, (_, i) => dailyCosmetics(`2026-12-${String(i + 1).padStart(2, '0')}`).map((c) => c.id).join()));
    expect(days.size).toBeGreaterThan(1);
  });
  it('picks only rotating ones of the right kind of rotation', () => {
    expect(dailyCosmetics('2026-12-20')).toHaveLength(2);
    expect(dailyCosmetics('2026-12-20').every((c) => c.rotation === 'daily')).toBe(true);
    expect(monthlyCosmetics('2026-12').every((c) => c.rotation === 'monthly')).toBe(true);
  });
});

describe('availability', () => {
  const item = (id: string) => COSMETICS.find((c) => c.id === id)!;
  it('says owned, always on sale, and what is needed first', () => {
    expect(availability(item('dusk'), none, '2026-12-20').status).toBe('owned');
    expect(availability(item('sakura'), none, '2026-12-20')).toEqual({ status: 'buy', where: 'Always on sale', until: null });
    expect(availability(item('showcase-5'), none, '2026-12-20')).toMatchObject({ status: 'needs', first: 'Fourth gallery slot' });
  });
  it('says whether a rotating look is on sale today', () => {
    const today = dailyCosmetics('2026-12-20')[0];
    expect(availability(today, none, '2026-12-20')).toMatchObject({ status: 'buy', until: 'day' });
    const absent = COSMETICS.filter((c) => c.rotation === 'daily').find((c) => !dailyCosmetics('2026-12-20').includes(c))!;
    expect(availability(absent, none, '2026-12-20').status).toBe('later');
    expect(availability(monthlyCosmetics('2026-12')[0], none, '2026-12-20')).toMatchObject({ status: 'buy', until: 'month' });
  });
});

import { sidebarBackground } from './cosmetics';
describe('sidebarBackground', () => {
  it('uses bought backgrounds only', () => {
    expect(sidebarBackground({ owned: ['ocean'], background: 'ocean' })).toBe('ocean');
    expect(sidebarBackground({ owned: [], background: 'ocean' })).toBeNull();
    expect(sidebarBackground({ owned: [], background: 'dusk' })).toBeNull();
    expect(sidebarBackground({ owned: [], background: 'splash:x' })).toBeNull();
    expect(sidebarBackground({ owned: [], background: 'dusk' }, 'aurora')).toBe('aurora');
  });
});
