import { describe, expect, it } from 'vitest';
import { asksIn, assignSpots, counterMenu, entranceAt, entrances, freeSeat, greeting, interiorOf, layoutOf, whoIsInside } from './interior';
import type { InteriorKind, Layout } from './interior';
import type { Place } from './people/places';
import type { Goal } from './people/town';

const KINDS: InteriorKind[] = ['cafe', 'restaurant', 'shop', 'police', 'hospital', 'station', 'home'];
const place = (id: number, kind: Place['kind'], extra: Partial<Place> = {}): Place => ({ id, kind, x: id * 10, z: 0, face: 0, at: { block: 0, s: 0 }, ...extra });

const inside = (l: Layout, x: number, z: number, margin = 0) => Math.abs(x) <= l.width / 2 - margin && Math.abs(z) <= l.depth / 2 - margin;
const inSolid = (l: Layout, x: number, z: number, r = 0) => l.solids.some((s) => Math.abs(x - s.x) < s.w / 2 + r && Math.abs(z - s.z) < s.d / 2 + r);

describe('going in', () => {
  it('has a room for cafés, restaurants, shops, the police, the hospital, stations and homes; none for the rest', () => {
    expect(interiorOf('cafe')).toBe('cafe');
    expect(interiorOf('food')).toBe('restaurant');
    expect(interiorOf('shop')).toBe('shop');
    expect(interiorOf('police')).toBe('police');
    expect(interiorOf('hospital')).toBe('hospital');
    expect(interiorOf('station')).toBe('station');
    expect(interiorOf('door')).toBe('home');
    for (const kind of ['bench', 'vending', 'stop', 'park', 'kiosk', 'parking', 'square'] as const) expect(interiorOf(kind)).toBeNull();
  });

  it('finds the door you stand at, facing it; homes are not doors to walk into', () => {
    const places = [place(0, 'cafe', { word: '喫茶' }), place(1, 'door'), place(2, 'bench'), place(3, 'shop', { word: '本屋', x: 50, z: 20, face: Math.PI })];
    const civic = [{ id: 'police', kind: 'police' as const, name: { say: '警察署', meaning: 'Police Station' }, x: 10, z: 0, face: Math.PI }];
    const list = entrances(places, civic, (w) => ({ say: w, meaning: w }));
    expect(list.map((e) => e.kind)).toEqual(['cafe', 'shop', 'police']);
    // The police station is the door place it was picked from: those who work there are inside.
    expect(list[2].place?.id).toBe(1);
    // At the café's door, facing it (face 0: +z); facing away, not.
    expect(entranceAt(list, 0, -1.5, 0)?.kind).toBe('cafe');
    expect(entranceAt(list, 0, -1.5, Math.PI)).toBeNull();
    expect(entranceAt(list, 0, -5, 0)).toBeNull();
    expect(entranceAt(list, 50, 21, Math.PI)?.name?.say).toBe('本屋');
  });
});

describe('the rooms', () => {
  it('one of each kind, made once, with room to walk from the door to the counter', () => {
    for (const kind of KINDS) {
      const l = layoutOf(kind);
      expect(layoutOf(kind)).toBe(l);
      expect(l.kind).toBe(kind);
      expect(inside(l, l.door.x, l.door.z, 0.3)).toBe(true);
      expect(inSolid(l, l.door.x, l.door.z, 0.4)).toBe(false);
      if (l.counter) {
        expect(inside(l, l.counter.x, l.counter.z, 0.3)).toBe(true);
        expect(inSolid(l, l.counter.x, l.counter.z, 0.3)).toBe(false);
      }
      for (const f of l.furniture) expect(inside(l, f.x, f.z), `${kind} ${f.piece}`).toBe(true);
      for (const s of l.staff) expect(inside(l, s.x, s.z, 0.2)).toBe(true);
    }
  });

  it('has somewhere to sit or stand for those inside, clear of the furniture but for their own seat', () => {
    for (const kind of KINDS) {
      const l = layoutOf(kind);
      expect(l.spots.length, kind).toBeGreaterThanOrEqual(3);
      for (const s of l.spots) {
        expect(inside(l, s.x, s.z, 0.2), `${kind} spot`).toBe(true);
        if (s.pose !== 'sit') expect(inSolid(l, s.x, s.z, 0.15), `${kind} standing spot ${s.x},${s.z}`).toBe(false);
      }
    }
    // A café has tables to sit at with a drink, and a queue at the counter; a shop, shelves to browse.
    expect(layoutOf('cafe').spots.filter((s) => s.pose === 'sit' && s.table).length).toBeGreaterThanOrEqual(6);
    expect(layoutOf('cafe').spots.some((s) => s.pose === 'stand')).toBe(true);
    expect(layoutOf('shop').spots.filter((s) => s.pose === 'browse').length).toBeGreaterThanOrEqual(6);
    expect(layoutOf('police').counter?.does).toBe('ask');
    expect(layoutOf('station').counter?.does).toBe('ticket');
    expect(layoutOf('home').counter).toBeNull();
  });
});

describe('who is inside', () => {
  const cafe = place(5, 'cafe');
  const home = place(6, 'door');
  const errand = (p: Place, pose: 'inside' | 'stand', arrived = true): Goal => ({ do: 'errand', errand: { place: p, why: 'doing_thirst', pose, stay: 30, satisfies: 'thirst' }, arrived });
  const people = [
    { goals: [errand(cafe, 'inside')], home },
    { goals: [errand(cafe, 'inside', false)], home },
    { goals: [errand(cafe, 'stand')], home },
    { goals: [errand(place(7, 'cafe'), 'inside')], home },
    // At home, or gone in there after their day.
    { goals: [{ do: 'inside', until: 50 } as Goal], home },
    // Something on top of their errand: they are out doing it.
    { goals: [errand(cafe, 'inside'), { do: 'walkTo', x: 0, z: 0 } as Goal], home },
  ];

  it('is whoever went in there on their errand, or is at home there', () => {
    expect(whoIsInside(people, cafe)).toEqual([0]);
    expect(whoIsInside(people, home)).toEqual([4]);
  });

  it('gives each a spot, keeps it, and leaves out who there is no room for', () => {
    const l = layoutOf('cafe');
    const first = assignSpots(l, [3, 8, 12], new Map());
    expect(new Set(first.values()).size).toBe(3);
    // Someone leaves, someone comes: the others stay where they were.
    const next = assignSpots(l, [8, 12, 20], first);
    expect(next.get(8)).toBe(first.get(8));
    expect(next.get(12)).toBe(first.get(12));
    expect([...next.values()].filter((k) => k === next.get(20))).toHaveLength(1);
    // The player's chair is not given away.
    const taken = new Set([first.get(8)!]);
    expect([...assignSpots(l, [8, 12], new Map(), taken).values()]).not.toContain(first.get(8));
    const crowd = Array.from({ length: l.spots.length + 5 }, (_, i) => i);
    expect(assignSpots(l, crowd, new Map()).size).toBe(l.spots.length);
    // The player sits on a free seat near them, not on a taken one.
    const seat = l.spots.findIndex((s) => s.seat);
    const s = l.spots[seat];
    expect(freeSeat(l, s.x, s.z, 1.2, new Set())).toBe(seat);
    expect(freeSeat(l, s.x, s.z, 1.2, new Set([seat]))).not.toBe(seat);
  });
});

describe('what is sold and said', () => {
  it('sells coffee in a café and food in a restaurant, named in the language', () => {
    const cafe = counterMenu('cafe', 'ja');
    expect(cafe[0]).toEqual({ kind: 'can', variant: 0, name: { say: 'コーヒー', reading: 'こーひー', meaning: 'a coffee' } });
    expect(counterMenu('restaurant', 'fr').every((m) => m.kind === 'food')).toBe(true);
    expect(counterMenu('shop', 'de').map((m) => m.kind)).toContain('flowers');
    expect(counterMenu('police', 'ja')).toEqual([]);
  });

  it('greets you at the counter, and asks you in at home only if they like you', () => {
    expect(greeting('cafe', 'ja')?.say).toBe('いらっしゃいませ！ご注文は？');
    expect(greeting('police', 'es')?.meaning).toBe('Hello. How can I help you?');
    expect(greeting('home', 'ko')?.meaning).toBe('Oh, it’s you! Come in, come in.');
    expect(asksIn(1.6)).toBe(true);
    expect(asksIn(0.5)).toBe(false);
  });
});
