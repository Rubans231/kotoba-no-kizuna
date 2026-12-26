import { describe, expect, it } from 'vitest';
import { generateCity, RIVER } from '../plan';
import { signWords } from '../styles';
import { count, line, TABLES } from './lines';
import type { Group } from './lines';
import { RING, Streets, ringAt, ringParam } from './paths';
import { describe as describePerson, makePersona } from './persona';
import { findPlaces } from './places';
import { Town, willAccept } from './town';
import type { PlayerState } from './town';

const plan = generateCity({ seed: 7, style: 'neon', names: ['Greetings', 'Food', 'Travel', 'Time'], title: 'Japanese' });
const streets = new Streets(plan);
const places = findPlaces(plan, streets, signWords('neon', 'ja'), 'ja');

describe('the pavements', () => {
  it('goes round a block and back to the same point', () => {
    for (const s of [0, 10, RING * 2 + 3, RING * 5, RING * 8 - 1]) {
      const at = ringAt(0, 0, s);
      expect(ringParam(0, 0, at.x, at.z)).toBeCloseTo(s, 5);
    }
  });

  it('finds a way between any two blocks, in steps no longer than a street, crossing only at the crossings', () => {
    const far = streets.route({ block: 0, s: 5 }, { block: streets.blocks.length - 1, s: 100 });
    expect(far.length).toBeGreaterThan(2);
    const start = streets.point({ block: 0, s: 5 });
    let prev = start;
    for (const wp of far) {
      const step = Math.hypot(wp.x - prev.x, wp.z - prev.z);
      // A block's side, or a bridge.
      expect(step).toBeLessThan(60 + (wp.cross ? 60 : 0));
      prev = wp;
    }
    expect(far.some((wp) => wp.cross)).toBe(true);
    const end = streets.point({ block: streets.blocks.length - 1, s: 100 });
    expect(Math.hypot(prev.x - end.x, prev.z - end.z)).toBeLessThan(0.01);
  });

  it('crosses the river only on a bridge', () => {
    const north = streets.blockAt(0, 78);
    const south = streets.blockAt(0, 234);
    const way = streets.route({ block: north, s: 0 }, { block: south, s: 0 });
    let prev = streets.point({ block: north, s: 0 });
    for (const wp of way) {
      const overRiver = (prev.z < RIVER.from && wp.z > RIVER.to) || (prev.z > RIVER.to && wp.z < RIVER.from);
      // Along x = a bridge's pavement, 9.5 m from the street's middle.
      if (overRiver) expect(Math.abs(((wp.x % 78) + 78) % 78 - 39)).toBeCloseTo(9.5, 5);
      prev = wp;
    }
  });
});

describe('places', () => {
  it('has somewhere for every need', () => {
    for (const kind of ['door', 'vending', 'bench', 'stop', 'square', 'kiosk', 'parking'] as const) expect(places.some((p) => p.kind === kind)).toBe(true);
    expect(places.some((p) => p.kind === 'food' || p.kind === 'cafe' || p.kind === 'shop')).toBe(true);
  });

  it('parks cars on the kerb, not in the middle of the road', () => {
    for (const p of places.filter((p) => p.car)) {
      // From the middle of the street.
      const offX = Math.abs((((p.car!.x % 78) + 78) % 78) - 39);
      const offZ = Math.abs((((p.car!.z % 78) + 78) % 78) - 39);
      expect(Math.min(offX, offZ)).toBeCloseTo(7.15, 1);
    }
  });
});

describe('people', () => {
  it('are the same for the same seed, with names in the language', () => {
    const a = makePersona(7, 3, 'ja');
    expect(makePersona(7, 3, 'ja')).toEqual(a);
    expect(a.name.reading).toBeTruthy();
    expect(/[぀-ヿ一-鿿]/.test(a.name.say)).toBe(true);
    expect(describePerson(a)).toMatch(/^(a|an) /);
  });

  it('go about: after a few minutes, most have walked somewhere and some went in', () => {
    const town = new Town(plan, streets, places, 'ja');
    const player: PlayerState = { x: 0, z: 20, facing: 0, carrying: null };
    const start = town.people.map((p) => ({ x: p.x, z: p.z }));
    const inside = new Set<number>();
    for (let t = 0; t < 240; t += 0.1) {
      town.step({ time: t, dt: 0.1, player, night: 0, solids: null });
      town.people.forEach((p, i) => p.activity === 'inside' && inside.add(i));
    }
    const moved = town.people.filter((p, i) => Math.hypot(p.x - start[i].x, p.z - start[i].z) > 15).length;
    expect(moved / town.people.length).toBeGreaterThan(0.6);
    expect(inside.size).toBeGreaterThan(10);
    // Nobody in the river.
    for (const p of town.people) if (p.activity !== 'gone') expect(p.z > RIVER.from + 1 && p.z < RIVER.to - 1 && Math.abs((((p.x % 78) + 78) % 78) - 39) > 11, `${p.persona.kind} at ${p.x},${p.z} ${p.activity}`).toBe(false);
    // They talked: on the phone or to each other, near the player.
    expect(town.events.some((e) => e.kind === 'said')).toBe(true);
  });

  it('wait for their green to cross', () => {
    const town = new Town(plan, streets, places, 'ja');
    const player: PlayerState = { x: 0, z: 20, facing: 0, carrying: null };
    let waited = 0;
    for (let t = 0; t < 60; t += 0.1) {
      town.step({ time: t, dt: 0.1, player, night: 0, solids: null });
      waited += town.people.filter((p) => p.activity === 'waitLight').length;
    }
    expect(waited).toBeGreaterThan(0);
  });

  it('who lets the player help depends on who they are, and asking again helps', () => {
    const base = makePersona(1, 1, 'en');
    const proud = { ...base, traits: { warmth: 0.5, trust: 0.8, pride: 1, chatty: 0.5, hurry: 0.2 }, seed: 0.5 };
    const open = { ...base, traits: { warmth: 0.9, trust: 0.9, pride: 0.1, chatty: 0.5, hurry: 0.2 }, seed: 0.5 };
    const wary = { ...base, traits: { warmth: 0.3, trust: 0.05, pride: 0.3, chatty: 0.5, hurry: 0.2 }, seed: 0.5 };
    expect(willAccept(open, 'carry', { asked: 0, need: 0.35, fondness: 0 }).yes).toBe(true);
    expect(willAccept(proud, 'carry', { asked: 0, need: 0.35, fondness: 0 })).toEqual({ yes: false, why: 'proud' });
    expect(willAccept(wary, 'carry', { asked: 0, need: 0.35, fondness: 0 })).toEqual({ yes: false, why: 'wary' });
    expect(willAccept(proud, 'carry', { asked: 2, need: 0.35, fondness: 2 }).yes).toBe(true);
  });

  it('a lost tourist follows the player who offers, and thanks them there', () => {
    const town = new Town(plan, streets, places, 'ja');
    const goal = places.find((p) => p.kind === 'square')!;
    const id = town.people.findIndex((p) => p.leader === null && p.follower === null);
    const person = town.people[id];
    person.x = goal.x + 60;
    person.z = goal.z;
    person.persona = { ...person.persona, traits: { ...person.persona.traits, trust: 0.9, pride: 0 } };
    town.loseNow(id, goal, 0);
    const player: PlayerState = { x: person.x + 1, z: person.z, facing: -Math.PI / 2, carrying: null };
    expect(town.offerHelp(id, 0).yes).toBe(true);
    // The player walks to the square; they follow.
    for (let t = 0; t < 40; t += 0.1) {
      player.x = Math.max(goal.x, player.x - 2 * 0.1);
      town.step({ time: t, dt: 0.1, player, night: 0, solids: null });
    }
    expect(town.events.some((e) => e.kind === 'helped' && e.id === id && e.what === 'lost')).toBe(true);
  });

  it('dropped shopping: what the player picks up counts, and they thank them', () => {
    const town = new Town(plan, streets, places, 'ja');
    const id = town.people.findIndex((p) => p.leader === null && p.follower === null);
    const person = town.people[id];
    const player: PlayerState = { x: person.x + 1, z: person.z, facing: 0, carrying: null };
    town.spillNow(id, { time: 0, player });
    const s = person.situation;
    if (s?.kind !== 'spill') throw new Error('no spill');
    const item = town.itemNear(s.items[0].x, s.items[0].z)!;
    town.pickUp(item.id, item.index);
    for (let t = 0; t < 40; t += 0.1) town.step({ time: t, dt: 0.1, player, night: 0, solids: null });
    expect(town.events.some((e) => e.kind === 'helped' && e.id === id && e.what === 'spill')).toBe(true);
  });

  it('luggage: the player carries a suitcase to the car, then they drive off', () => {
    const town = new Town(plan, streets, places, 'ja');
    const car = places.find((p) => p.kind === 'parking')!;
    const id = town.people.findIndex((p) => p.leader === null && p.follower === null);
    const person = town.people[id];
    const start = streets.point(car.at);
    person.x = start.x;
    person.z = start.z;
    person.persona = { ...person.persona, traits: { ...person.persona.traits, trust: 1, pride: 0 } };
    town.luggageNow(id, car, 0);
    const player: PlayerState = { x: person.x, z: person.z, facing: 0, carrying: null };
    expect(town.offerHelp(id, 0).yes).toBe(true);
    player.carrying = { id };
    let delivered = false;
    for (let t = 0; t < 120; t += 0.1) {
      if (!delivered && person.activity === 'stand') {
        player.x = car.x;
        player.z = car.z;
        expect(town.carNear(player)).toBe(id);
        town.deliver(player);
        delivered = true;
      }
      town.step({ time: t, dt: 0.1, player, night: 0, solids: null });
    }
    expect(delivered).toBe(true);
    expect(town.events.some((e) => e.kind === 'helped' && e.id === id && e.what === 'luggage')).toBe(true);
    expect(town.cars.get(car.id)!.away).toBe(true);
  });
});

describe('lines', () => {
  it('has every line in every language, in the same order, with a reading for Japanese and Chinese', () => {
    for (const [language, table] of Object.entries(TABLES)) {
      for (const group of Object.keys(TABLES.en) as Group[]) {
        expect(table[group]?.length, `${language} ${group}`).toBe(count(group));
        if (language === 'ja' || language === 'zh') for (const l of table[group]) expect(Array.isArray(l), `${language} ${group}`).toBe(true);
      }
    }
  });

  it('fills in a name and a place, in the reading too', () => {
    const said = line('ja', 'lostAsk', 0, { place: { say: '本屋', reading: 'ほんや', meaning: 'bookshop' } });
    expect(said).toEqual({ say: 'すみません、本屋はどこですか？', reading: 'すみません、ほんやはどこですか', meaning: 'Excuse me, where is bookshop?' });
    expect(line('xx', 'greet', 0).say).toBe('Hello.');
  });
});
