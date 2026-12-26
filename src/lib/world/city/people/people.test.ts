import { describe, expect, it } from 'vitest';
import { generateCity, RIVER } from '../plan';
import { signWords } from '../styles';
import { CitySolids } from '../walk';
import { compilePlan, direct } from './director';
import { count, line, TABLES } from './lines';
import type { Group } from './lines';
import { RING, Streets, ringAt, ringParam } from './paths';
import { describe as describePerson, makePersona } from './persona';
import { findPlaces } from './places';
import { NO_TENDENCIES, localReputation, record } from './tendencies';
import { cityThings } from './things';
import type { Thing } from './things';
import { Town, newPlayer, willAccept } from './town';
import type { PlayerState } from './town';
import { optionsAt } from './verbs';

const plan = generateCity({ seed: 7, style: 'neon', names: ['Greetings', 'Food', 'Travel', 'Time'], title: 'Japanese' });
const streets = new Streets(plan);
const solids = new CitySolids(plan);
const words = signWords('neon', 'ja');
const places = findPlaces(plan, streets, words, 'ja');
const makeTown = (tendencies = NO_TENDENCIES) => new Town(plan, streets, places, cityThings(plan, places, words, solids), 'ja', { tendencies: structuredClone(tendencies) });
const run = (town: Town, player: PlayerState, from: number, seconds: number, each?: (t: number) => void) => {
  for (let t = from; t < from + seconds; t += 0.1) {
    town.step({ time: t, dt: 0.1, player, night: 0, solids });
    each?.(t);
  }
  return from + seconds;
};
/** Someone alone (not one of a pair), to test with. */
const alone = (town: Town, pick = 0) => town.people.map((p, i) => ({ p, i })).filter(({ p }) => p.leader === null && p.follower === null)[pick].i;
const hand = (town: Town, id: number, thing: Thing) => (town as unknown as { give(id: number, t: Thing): void }).give(id, thing);

describe('the pavements', () => {
  it('goes round a block and back to the same point', () => {
    for (const s of [0, 10, RING * 2 + 3, RING * 5, RING * 8 - 1]) {
      const at = ringAt(0, 0, s);
      expect(ringParam(0, 0, at.x, at.z)).toBeCloseTo(s, 5);
    }
  });

  it('finds a way between any two blocks, crossing only at the crossings', () => {
    const far = streets.route({ block: 0, s: 5 }, { block: streets.blocks.length - 1, s: 100 });
    let prev = streets.point({ block: 0, s: 5 });
    for (const wp of far) {
      // A block's side, or a bridge.
      expect(Math.hypot(wp.x - prev.x, wp.z - prev.z)).toBeLessThan(60 + (wp.cross ? 60 : 0));
      prev = wp;
    }
    expect(far.some((wp) => wp.cross)).toBe(true);
  });

  it('crosses the river only on a bridge', () => {
    const way = streets.route({ block: streets.blockAt(0, 78), s: 0 }, { block: streets.blockAt(0, 234), s: 0 });
    let prev = streets.point({ block: streets.blockAt(0, 78), s: 0 });
    for (const wp of way) {
      if ((prev.z < RIVER.from && wp.z > RIVER.to) || (prev.z > RIVER.to && wp.z < RIVER.from)) expect(Math.abs((((wp.x % 78) + 78) % 78) - 39)).toBeCloseTo(9.5, 5);
      prev = wp;
    }
  });
});

describe('the city’s things', () => {
  it('has something to do with everything in the street', () => {
    const things = cityThings(plan, places, words, solids);
    for (const kind of ['bench', 'vending', 'lamp', 'tree', 'bin', 'door', 'car', 'shelter', 'kiosk', 'fountain', 'sign'] as const) expect(things.all.some((t) => t.kind === kind), kind).toBe(true);
  });

  it('a thrown thing flies, lands and stops', () => {
    const town = makeTown();
    for (const p of town.people) p.x += 5000;
    const player = newPlayer(0, 20);
    const ball = town.things.add('ball', 0, 20);
    town.pickUp(player, ball);
    expect(player.holding).toBe(ball.id);
    town.putDown(player, true);
    let furthest = 0;
    run(town, player, 0, 8, () => (furthest = Math.max(furthest, ball.z - 20)));
    // It flew (maybe off the first lamp it met), and is still.
    expect(furthest).toBeGreaterThan(5);
    expect(Math.hypot(ball.vx, ball.vz)).toBe(0);
  });

  it('offers what fits what the player faces', () => {
    const town = makeTown();
    const bench = town.things.all.find((t) => t.kind === 'bench')!;
    // Nobody else in the way.
    for (const p of town.people) p.x += 5000;
    run(town, newPlayer(5000, 5000), 0, 0.1);
    const player = newPlayer(bench.x, bench.z);
    expect(optionsAt(town, player, 'ja', () => null)[0].verb).toBe('sit');
    const door = town.things.all.find((t) => t.kind === 'door')!;
    expect(optionsAt(town, { ...player, x: door.x, z: door.z }, 'ja', () => null).map((o) => o.verb)).toContain('knock');
  });
});

describe('people', () => {
  it('are the same for the same seed, with names in the language', () => {
    const a = makePersona(7, 3, 'ja');
    expect(makePersona(7, 3, 'ja')).toEqual(a);
    expect(/[぀-ヿ一-鿿]/.test(a.name.say)).toBe(true);
    expect(describePerson(a)).toMatch(/^(a|an) /);
  });

  it('go about their day: walk somewhere, go in, buy and drink', () => {
    const town = makeTown();
    const player = newPlayer(0, 20);
    const start = town.people.map((p) => ({ x: p.x, z: p.z }));
    let hidden = 0;
    run(town, player, 0, 240, () => (hidden = Math.max(hidden, town.people.filter((p) => p.pose === 'hidden').length)));
    expect(town.people.filter((p, i) => Math.hypot(p.x - start[i].x, p.z - start[i].z) > 15).length / town.people.length).toBeGreaterThan(0.6);
    expect(hidden).toBeGreaterThan(10);
    // Drinks were bought and drunk: the cans emptied.
    expect(town.things.portable.some((t) => t.kind === 'empty')).toBe(true);
    for (const p of town.people) if (p.pose !== 'hidden') expect(p.z > RIVER.from + 1 && p.z < RIVER.to - 1 && Math.abs((((p.x % 78) + 78) % 78) - 39) > 11).toBe(false);
  });

  it('who lets the player help depends on who they are, and asking again helps', () => {
    const base = makePersona(1, 1, 'en');
    const traits = (t: Partial<typeof base.traits>) => ({ ...base, traits: { ...base.traits, hurry: 0.2, ...t }, seed: 0.5 });
    expect(willAccept(traits({ warmth: 0.9, trust: 0.9, pride: 0.1 }), 'carry', { asked: 0, need: 0.35, fondness: 0 }).yes).toBe(true);
    expect(willAccept(traits({ warmth: 0.5, trust: 0.8, pride: 1 }), 'carry', { asked: 0, need: 0.35, fondness: 0 })).toEqual({ yes: false, why: 'proud' });
    expect(willAccept(traits({ warmth: 0.3, trust: 0.05, pride: 0.3 }), 'carry', { asked: 0, need: 0.35, fondness: 0 })).toEqual({ yes: false, why: 'wary' });
    expect(willAccept(traits({ warmth: 0.5, trust: 0.8, pride: 1 }), 'carry', { asked: 2, need: 0.35, fondness: 2 }).yes).toBe(true);
  });

  it('too heavy a load slows them, and they stop to rest', () => {
    const town = makeTown();
    const id = alone(town);
    const person = town.people[id];
    const player = newPlayer(5000, 5000);
    run(town, player, 0, 1);
    const light = town.strain(id);
    for (let k = 0; k < 3; k++) hand(town, id, town.things.add('suitcase', person.x, person.z, { owner: id }));
    expect(town.strain(id)).toBeGreaterThan(light + 1);
    person.goals = [];
    let rested = false;
    run(town, player, 1, 60, () => (rested ||= person.pose === 'rest'));
    expect(rested).toBe(true);
  });

  it('bumped into, they drop their bag; the shopping spills; they pick it all up again', () => {
    const town = makeTown();
    const id = alone(town, 1);
    const person = town.people[id];
    person.persona = { ...person.persona, traits: { ...person.persona.traits, hurry: 0 } };
    for (const t of person.hands) town.things.all[t].gone = true;
    person.hands.length = 0;
    const bag = town.things.add('bag', person.x, person.z, { owner: id });
    for (let k = 0; k < 3; k++) town.things.add('food', 0, 0, { owner: id, inside: bag.id });
    hand(town, id, bag);
    // Standing, so that they buy nothing else meanwhile.
    person.goals = [{ do: 'stay', pose: 'stand', until: 1e6 }];
    const player = newPlayer(person.x, person.z);
    let t = 0;
    let dropped = false;
    let spilled = false;
    for (let k = 0; k < 30 && !dropped; k++) {
      // Run into them (again, if they kept hold of it).
      // Running (walking past doesn't knock anyone).
      Object.assign(player, { x: person.x + 0.3, z: person.z, speed: 9 });
      t = run(town, player, t, 0.2);
      dropped = !person.hands.includes(bag.id);
      spilled = town.things.contents(bag).length < 3;
      Object.assign(player, { x: 5000, speed: 0 });
      t = run(town, player, t, 3);
    }
    expect(dropped).toBe(true);
    expect(spilled).toBe(true);
    run(town, player, t, 90);
    expect(person.hands).toContain(bag.id);
    expect(town.things.contents(bag).length).toBe(3);
    expect(town.tendencies.deeds.bumped).toBeGreaterThan(0);
  });

  it('take what is theirs and they ask for it back; give it back and they are grateful', () => {
    const town = makeTown();
    const id = alone(town, 2);
    const person = town.people[id];
    person.persona = { ...person.persona, traits: { ...person.persona.traits, trust: 0.8 } };
    person.goals = [{ do: 'stay', pose: 'stand', until: 1000 }];
    // Left some way off (not at their feet: that would be picking it up for them).
    const player = newPlayer(person.x + 9, person.z);
    const parcel = town.things.add('parcel', person.x + 8.5, person.z, { owner: id });
    run(town, player, 0, 0.2);
    town.pickUp(player, parcel);
    run(town, player, 0.2, 6);
    expect(person.request?.kind).toBe('back');
    const before = town.memory[id]?.fondness ?? 0;
    expect(town.handTo(player, id).taken).toBe(true);
    expect(person.hands).toContain(parcel.id);
    expect(town.memory[id].fondness).toBeGreaterThan(before);
    expect(town.tendencies.deeds.returned).toBe(1);
  });

  it('picking up what they just dropped is helping: they wait for it, and thank the player', () => {
    const town = makeTown();
    const id = alone(town, 5);
    const person = town.people[id];
    person.goals = [{ do: 'stay', pose: 'stand', until: 1e6 }];
    const player = newPlayer(person.x + 1.5, person.z);
    const apple = town.things.add('food', person.x + 1, person.z, { owner: id });
    person.missing.push({ thing: apple.id, noticeAt: 0 });
    run(town, player, 0, 0.2);
    town.pickUp(player, apple);
    expect(town.happenings.some((h) => h.what === 'took')).toBe(false);
    expect(town.handTo(player, id).taken).toBe(true);
    expect(town.events.some((e) => e.kind === 'helped' && e.id === id)).toBe(true);
  });

  it('a police officer comes for a player who hits people, and paying the fine settles it', () => {
    const town = makeTown();
    const victim = alone(town, 6);
    const person = town.people[victim];
    const player = newPlayer(person.x + 2, person.z);
    run(town, player, 0, 0.2);
    for (let k = 0; k < 2; k++) town.happen({ what: 'hit', actor: 'player', x: person.x, z: person.z, to: victim }, player);
    expect(town.heat).toBeGreaterThan(3);
    let asked = false;
    for (let t = 0.2; t < 120 && !asked; t += 0.1) {
      town.step({ time: t, dt: 0.1, player, night: 0, solids });
      asked = town.people.some((p) => p.persona.kind === 'officer' && p.request?.kind === 'police');
    }
    expect(asked).toBe(true);
    const at = town.people.findIndex((p) => p.request?.kind === 'police');
    const paid = town.police(player, at, 'pay');
    expect(paid.fine).toBeGreaterThan(0);
    expect(town.heat).toBe(0);
  });

  it('punched, they are hurt; the proud and strong fight back, and hurt the player', () => {
    const town = makeTown();
    const id = alone(town, 8);
    const p = town.people[id];
    p.persona = { ...p.persona, kind: 'office', age: 30, strength: 22, traits: { ...p.persona.traits, pride: 0.9, trust: 0.7 } };
    p.goals = [{ do: 'stay', pose: 'stand', until: 1e6 }];
    const player = newPlayer(p.x + 1, p.z);
    run(town, player, 0, 0.2);
    town.punch(player, id);
    expect(p.health).toBeLessThan(1);
    expect(p.goals.some((g) => g.do === 'fight')).toBe(true);
    expect(town.heat).toBeGreaterThan(3);
    expect(town.tendencies.deeds.punched).toBe(1);
    run(town, player, 0.2, 10);
    expect(player.health).toBeLessThan(1);
  });

  it('a pocket picked from behind, unseen: their shards, and they notice later', () => {
    const town = makeTown();
    const id = alone(town, 9);
    const p = town.people[id];
    p.persona = { ...p.persona, kind: 'office', traits: { ...p.persona.traits, trust: 1 } };
    p.wallet = 40;
    p.phoneUntil = 1e6;
    p.turn = 0;
    const player = newPlayer(p.x, p.z - 0.8);
    let got = 0;
    for (let k = 0; k < 10 && !got; k++) got = town.pickpocket(player, id);
    expect(got).toBe(40);
    expect(p.walletNoticeAt).not.toBeNull();
  });

  it('caught picking a pocket: "Thief!", and the police want a word', () => {
    const town = makeTown();
    const officer = town.people.findIndex((p) => p.persona.kind === 'officer');
    const player = newPlayer(town.people[officer].x + 1, town.people[officer].z);
    run(town, player, 0, 0.2);
    expect(town.pickpocket(player, officer)).toBe(0);
    expect(town.people[officer].goals.some((g) => g.do === 'arrest')).toBe(true);
    expect(town.heat).toBeGreaterThan(0);
  });

  it('someone walking with the player stops when told', () => {
    const town = makeTown();
    const id = alone(town, 7);
    town.follow(id);
    expect(town.people[id].goals.some((g) => g.do === 'follow')).toBe(true);
    town.stopFollowing(id, newPlayer(0, 0));
    expect(town.people[id].goals.some((g) => g.do === 'follow')).toBe(false);
  });

  it('rubbish dropped is picked up and binned by someone tidy', () => {
    const town = makeTown();
    const id = alone(town, 3);
    const person = town.people[id];
    const player = newPlayer(person.x + 1, person.z);
    const can = town.things.add('empty', person.x, person.z, { owner: 'player', heldBy: 'player' });
    player.holding = can.id;
    run(town, player, 0, 0.2);
    town.putDown(player);
    expect(town.tendencies.deeds.littered).toBe(1);
    for (const t of person.hands) town.things.all[t].gone = true;
    person.hands.length = 0;
    person.goals.push({ do: 'fetch', thing: can.id, then: 'bin' });
    run(town, { ...player, x: 5000 }, 0.2, 90);
    expect(can.gone).toBe(true);
  });

  it('someone lost follows the player who shows them the way, and thanks them there', () => {
    const town = makeTown();
    const goal = places.find((p) => p.kind === 'square')!;
    const id = alone(town, 4);
    const person = town.people[id];
    person.x = goal.x + 40;
    person.z = goal.z;
    person.goals = [{ do: 'errand', errand: { place: goal, why: 'doing_sightsee', pose: 'stand', stay: 10, satisfies: 'duty' } }, { do: 'lost', place: goal, until: 100, asked: true }];
    const player = newPlayer(person.x + 1, person.z);
    run(town, player, 0, 0.2);
    expect(town.offerGuide(player, id, true)).toBe(true);
    let helped = false;
    for (let t = 0.2; t < 60 && !helped; t += 0.1) {
      player.x = Math.max(goal.x, player.x - 0.2);
      player.facing = -Math.PI / 2;
      town.step({ time: t, dt: 0.1, player, night: 0, solids });
      helped = town.events.some((e) => e.kind === 'helped' && e.id === id);
    }
    expect(helped).toBe(true);
    expect(town.tendencies.deeds.guided).toBe(1);
  });
});

describe('the world around the player', () => {
  it('a helpful player is asked for help, and not told off', () => {
    let kindly = NO_TENDENCIES;
    for (let k = 0; k < 12; k++) kindly = record(kindly, 'helped', null);
    expect(localReputation(kindly, null).kind).toBeGreaterThan(0.5);
    const town = makeTown(kindly);
    const player = newPlayer(0, 20);
    run(town, player, 0, 5);
    const whys: string[] = [];
    let last = -100;
    let seed = 1;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 5; t < 3000; t += 5) {
      // The town moves on between tries, so others come near.
      if (t % 100 === 0) run(town, player, t, 5);
      const h = direct(town, player, t, last, chance);
      if (h) {
        whys.push(h.why);
        last = t;
      }
    }
    expect(whys.some((w) => /help|way|hand|chat|talk/.test(w))).toBe(true);
    expect(whys.some((w) => /told off/.test(w))).toBe(false);
  });

  it('reads the language model’s plan into goals, and refuses what doesn’t fit', () => {
    const town = makeTown();
    const id = alone(town);
    const ok = compilePlan(town, { person: id, why: 'wants to chat', steps: [{ do: 'goto', place: 'vending' }, { do: 'approach', ask: 'chat', say: 'こんにちは！', reading: 'こんにちは', meaning: 'Hello!' }] }, [id], 0);
    expect(ok?.goals.map((g) => g.do)).toEqual(['walkTo', 'approach']);
    expect(compilePlan(town, { person: id, steps: [{ do: 'fly' }] }, [id], 0)).toBeNull();
    expect(compilePlan(town, { person: id + 1, steps: [{ do: 'wait' }] }, [id], 0)).toBeNull();
    expect(compilePlan(town, { person: id, steps: [{ do: 'approach', ask: 'thing', thing: 'bench' }] }, [id], 0)).toBeNull();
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

  it('fills in a name, a place and a thing, in the reading too', () => {
    expect(line('ja', 'lostAsk', 0, { place: { say: '本屋', reading: 'ほんや', meaning: 'bookshop' } })).toEqual({ say: 'すみません、本屋はどこですか？', reading: 'すみません、ほんやはどこですか', meaning: 'Excuse me, where is bookshop?' });
    expect(line('ja', 'askThing', 0, { thing: { say: '飲み物', reading: 'のみもの', meaning: 'drink' } }).reading).toBe('すみません、のみもの、もっていませんか');
    expect(line('xx', 'greet', 0).say).toBe('Hello.');
  });
});
