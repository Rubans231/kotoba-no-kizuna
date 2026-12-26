import type { Phrase } from '../encounters';
import { random } from '../../random';
import type { CityPlan } from '../plan';
import { KERB } from '../plan';
import { greenFor } from '../traffic';
import type { CitySolids } from '../walk';
import { groundAt } from '../walk';
import { count, line } from './lines';
import type { Doing, Group } from './lines';
import type { Axis, Streets, Waypoint } from './paths';
import { makePersona } from './persona';
import type { Kind, Persona } from './persona';
import type { Place, PlaceKind } from './places';
import { prior, react } from './react';
import type { HappeningKind, Reaction, Role } from './react';
import { STRANGER, remember } from './talk';
import type { Acquaintance } from './talk';
import { localReputation, record, spend } from './tendencies';
import type { Deed, Tendencies } from './tendencies';
import { KINDS, Things, thingName } from './things';
import type { Actor, Thing, ThingKind } from './things';
import type { Civic } from '../civic';

/**
 * The people of the city, and what they do with each other, with things and
 * with the player. Nothing here is a scripted situation: people have needs,
 * goals, things in their hands, moods, and eyes.
 *
 * - Needs (thirst, hunger, rest, company, errands, work, home) send them
 *   somewhere; what they do there makes or uses things: a drink bought and
 *   drunk, the empty can binned (or dropped, by the careless), shopping in a
 *   bag, a parcel delivered, suitcases loaded into a car.
 * - What they carry weighs: too much for them and they slow, rest, and may
 *   drop it; a dropped bag spills. Whoever notices goes back for it.
 * - They see what happens near them (a thing taken, rubbish dropped, a bump,
 *   something thrown, a wave, a knock at their door...) and react as who
 *   they are (react.ts): a word, a look, going up to whoever did it, keeping
 *   away, asking for their things back, chasing after them.
 * - They ask too: the way, when they don't know the city; a hand, when what
 *   they carry is too heavy; the thing they need, from whoever has it.
 * - They have moods, habits while they wait (their phone, their watch, a
 *   stretch, a yawn at night), keep their distance from each other, stop to
 *   chat with people they know, and look at whoever lingers close.
 *
 * The player is one more actor: what they do goes through the same
 * happenings, is counted in their tendencies (tendencies.ts), and shapes how
 * people take them. What happens next around the player is chosen from those
 * tendencies too (director.ts), and may be proposed by the language model.
 * Deterministic for a seed, but for the time the scene passes in.
 */

export type Need = 'thirst' | 'hunger' | 'rest' | 'social' | 'shop' | 'duty' | 'home';
const NEEDS: Need[] = ['thirst', 'hunger', 'rest', 'social', 'shop', 'duty', 'home'];

/** How they hold themselves now, for the drawing. */
export type Pose = 'walk' | 'stand' | 'sit' | 'browse' | 'crouch' | 'waitBus' | 'rest' | 'sweep' | 'talk' | 'drink' | 'look' | 'down' | 'punch' | 'hidden';

/** A gesture while they wait. */
export type Gesture = 'phone' | 'watch' | 'stretch' | 'yawn' | 'lookAround' | 'wave' | null;

export interface Errand {
  place: Place;
  why: Doing;
  pose: 'stand' | 'sit' | 'inside' | 'browse' | 'waitBus' | 'sweep' | 'load';
  stay: number;
  satisfies: Need | null;
}

/** What someone wants from whoever they go up to. */
export type Request =
  | { kind: 'carry'; thing: number }
  | { kind: 'way'; place: Place }
  | { kind: 'thing'; want: ThingKind }
  | { kind: 'back'; thing: number }
  | { kind: 'yours'; thing: number }
  | { kind: 'chat' }
  | { kind: 'scold'; why: HappeningKind }
  | { kind: 'regular' }
  | { kind: 'say'; phrase: Phrase }
  /** A police officer, about what the player did. */
  | { kind: 'police'; why: HappeningKind | 'kept' };

export type Goal =
  | { do: 'errand'; errand: Errand; arrived?: boolean; until?: number; lostAfter?: number }
  | { do: 'stay'; pose: Pose; until: number; face?: number }
  | { do: 'walkTo'; x: number; z: number }
  | { do: 'fetch'; thing: number; then?: 'keep' | 'bin' | 'return'; crouchedAt?: number }
  | { do: 'bring'; thing: number; to: Actor; giveUpAt?: number }
  | { do: 'bin'; thing: number }
  | { do: 'consume'; thing: number; until: number }
  | { do: 'approach'; who: Actor; request: Request; until: number }
  | { do: 'follow'; who: Actor; until: number; to?: Place }
  | { do: 'chase'; thing: number; until: number }
  | { do: 'watch'; who: Actor; until: number }
  | { do: 'avoid'; who: Actor; until: number }
  | { do: 'lost'; place: Place; until: number; asked: boolean }
  | { do: 'talk'; with: Actor; until: number }
  | { do: 'inside'; until: number }
  | { do: 'away'; until: number }
  /** Let go of what they hold, there. */
  | { do: 'drop' }
  /** Go to the player and give them what they hold. */
  | { do: 'present'; until: number }
  /** A police officer after the player. */
  | { do: 'arrest'; until: number }
  /** Fighting someone: close in, and hit. */
  | { do: 'fight'; who: Actor; until: number; nextHit?: number }
  /** Running away from someone. */
  | { do: 'flee'; who: Actor; until: number };

export interface Person {
  persona: Persona;
  x: number;
  z: number;
  turn: number;
  /** m/s now. */
  speed: number;
  pose: Pose;
  gesture: Gesture;
  gestureUntil: number;
  /** Goals, the current last; their day (an errand) at the bottom. */
  goals: Goal[];
  /** What they hold: things' numbers. */
  hands: number[];
  route: Waypoint[];
  leg: number;
  routeTo: string;
  needs: Record<Need, number>;
  home: Place;
  work: Place | null;
  /** Walking beside this one (a friend, a child with a parent). */
  leader: number | null;
  follower: number | null;
  /** Stopped by the player to talk, until then. */
  heldUntil: number;
  /** What they ask the player, once they stand before them. */
  request: Request | null;
  /** Waiting for the player's answer until then. */
  waitingUntil: number;
  phoneUntil: number;
  nextLine: number;
  chat: number;
  crossing: boolean;
  /** -1 (cross, upset) to 1 (happy). */
  mood: number;
  /** Things they lost sight of, and when they'll notice. */
  missing: { thing: number; noticeAt: number }[];
  /** When they last reacted to something. */
  reactedAt: number;
  /** How long the player has been close to them, s. */
  watched: number;
  pace: number;
  /** When they last stopped for a word with someone they know. */
  metAt: number;
  /** Resting from a heavy load: until then; the next rest. */
  restUntil: number;
  restAt: number;
  /** When the player last talked with them. */
  talkedAt: number;
  /** 0 to 1; knocked down (lying on the ground) until then. */
  health: number;
  downUntil: number;
  /** Shards in their wallet (a pickpocket's prize); and when they'll notice it's gone. */
  wallet: number;
  walletNoticeAt: number | null;
  /** Hitting out (a punch thrown) until then, for the drawing. */
  punchUntil: number;
}

/** Something said, for the scene to show and voice. */
export interface Said {
  id: number;
  phrase: Phrase;
  how: 'phone' | 'pair' | 'mutter' | 'reply' | 'nod';
  at: number;
}

export type TownEvent =
  | { kind: 'said'; said: Said }
  /** Someone came up to the player and waits for an answer. */
  | { kind: 'invite'; id: number }
  /** For the player, in words (no one answered the door...). */
  | { kind: 'note'; text: string }
  /** The player helped someone. */
  | { kind: 'helped'; id: number; what: string }
  /** The bus the player waited for is here. */
  | { kind: 'bus' }
  | { kind: 'sound'; sound: 'honk' | 'thud' | 'clang' | 'coin' | 'knock' | 'can'; x: number; z: number }
  /** Caught by the police: taken to the station. */
  | { kind: 'arrested'; fine: number }
  /** Hit by a car (or knocked out): taken to the hospital. */
  | { kind: 'hospital'; why?: 'car' | 'fight' }
  /** The player was hit, this hard (0 to 1). */
  | { kind: 'hurt'; damage: number }
  /** Shards taken from someone's pocket. */
  | { kind: 'stole'; amount: number };

export interface Happening {
  what: HappeningKind;
  actor: Actor;
  x: number;
  z: number;
  thing?: number;
  /** Done to: a person. */
  to?: number;
  at: number;
}

/** What the player is and holds. */
export interface PlayerState {
  x: number;
  z: number;
  facing: number;
  /** m/s, and in the air: for bumps and jumps. */
  speed: number;
  airborne: boolean;
  holding: number | null;
  /** Waiting for the bus at this stop (a thing's number), since then. */
  waitingBus: { stop: number; since: number } | null;
  /** In the road since then. */
  roadSince: number | null;
  /** The district they are in (by plan.districts), for their reputation. */
  district: number | null;
  /** 0 to 1: hit too often, they're knocked out (and wake up at the hospital). */
  health: number;
}

export function newPlayer(x: number, z: number): PlayerState {
  return { x, z, facing: 0, speed: 0, airborne: false, holding: null, waitingBus: null, roadSince: null, district: null, health: 1 };
}

export interface StepContext {
  time: number;
  dt: number;
  player: PlayerState;
  night: number;
  solids: CitySolids | null;
}

type Thrown = Thing & { thrownBy?: Actor };
type Car = Thing & { leaving?: number; back?: number };

const KIND_SPEED: Record<Kind, number> = {
  officer: 1.35, office: 1.45, student: 1.3, elder: 0.85, parent: 1.15, child: 1.15, dogwalker: 1.05, courier: 1.8, tourist: 1.05, traveller: 1.1, shopper: 1.2, jogger: 3.3, friend: 1.2, cleaner: 0.7,
};
const GROWTH: Partial<Record<Kind, Partial<Record<Need, number>>>> = {
  office: { duty: 0.5, thirst: 0.18, hunger: 0.14, home: 0.05 },
  student: { duty: 0.35, thirst: 0.2, social: 0.2, hunger: 0.12, home: 0.05 },
  elder: { rest: 0.4, shop: 0.2, thirst: 0.12, home: 0.12 },
  parent: { rest: 0.25, hunger: 0.2, shop: 0.2, home: 0.1 },
  dogwalker: { duty: 0.45, rest: 0.2, home: 0.08 },
  courier: { duty: 1.2, thirst: 0.15 },
  tourist: { duty: 0.45, thirst: 0.2, hunger: 0.15, rest: 0.15 },
  traveller: { duty: 0.5, home: 0.05 },
  shopper: { shop: 0.5, hunger: 0.12, thirst: 0.15, rest: 0.12, home: 0.08 },
  jogger: { duty: 0.7, thirst: 0.3, rest: 0.15 },
  friend: { social: 0.5, hunger: 0.15, thirst: 0.15 },
  cleaner: { duty: 0.8, rest: 0.12 },
  officer: { duty: 0.9, thirst: 0.1 },
};
/** Police officers in the city. */
const OFFICERS = 6;
/** How much each thing done by the player makes the police want a word (heat), and how fast it cools, per minute. */
const HEAT: Partial<Record<HappeningKind, number>> = { hit: 3, punched: 4, pickpocketed: 3, took: 1.2, kicked: 0.7, bumped: 0.5, littered: 0.25, inRoad: 0.4, jumpedOn: 0.2 };
const COOLING = 1;
/** Heat at which an officer comes. */
const WANTED = 3;
const POPULATION = 210;
/** Said only this near the player (m). */
const EARSHOT = 32;
/** Seen this far. */
const SIGHT = 18;
/** Close enough to hand something over, or to talk. */
const REACH = 1.6;
/** Personal space between people. */
const SPACE = 0.75;
const CELL = 8;

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const top = (p: Person): Goal | undefined => p.goals[p.goals.length - 1];

/** How likely someone lets the player help, and why they'd say no. Pure. */
export function willAccept(persona: Persona, what: 'carry' | 'guide' | 'gift', options: { asked: number; need: number; fondness: number }): { yes: boolean; why: 'wary' | 'proud' | 'hurry' } {
  const { warmth, trust, pride, hurry } = persona.traits;
  const score = 0.25 + trust * 0.4 + warmth * 0.15 - pride * (what === 'gift' ? 0.2 : 0.45) - (what === 'guide' ? 0 : hurry * 0.1) + options.need * 0.3 + options.asked * 0.22 + options.fondness * 0.08;
  const bar = 0.45 + (persona.seed - 0.5) * 0.2;
  const why = 1 - trust >= pride && 1 - trust >= hurry ? 'wary' : pride >= hurry ? 'proud' : 'hurry';
  return { yes: score > bar, why };
}

export interface TownOptions {
  density?: number;
  signPhrase?: (word: string) => Phrase;
  /** What they remember of the player, by person. */
  memory?: Record<number, Acquaintance>;
  tendencies?: Tendencies;
}

export class Town {
  readonly people: Person[] = [];
  readonly events: TownEvent[] = [];
  readonly happenings: Happening[] = [];
  readonly things: Things;
  readonly streets: Streets;
  readonly places: Place[];
  /** What each remembers of the player. */
  readonly memory: Record<number, Acquaintance>;
  tendencies: Tendencies;
  /** Memory or tendencies changed since last saved. */
  dirty = false;
  /** What each last said, and when: for the conversation to show. */
  readonly lastWords = new Map<number, { phrase: Phrase; at: number }>();
  private readonly next: () => number;
  private readonly byKind = new Map<PlaceKind, Place[]>();
  private time = 0;
  private readonly language: string;
  private readonly districts: CityPlan['districts'];
  private readonly signPhrase: (word: string) => Phrase;
  /** People by cell, every frame: who sees what, personal space. */
  private readonly cells = new Map<string, number[]>();
  /** Things the player carries for someone (still theirs). */
  private readonly helping = new Set<number>();
  /** How much the police want a word with the player; the officer on it. */
  heat = 0;
  private officerOn: number | null = null;
  /** The hospital, the police station, the train stations (civic.ts), set by whoever made the town. */
  civic: Civic[] = [];

  constructor(plan: Pick<CityPlan, 'seed' | 'districts'>, streets: Streets, places: Place[], things: Things, language: string, options: TownOptions = {}) {
    this.streets = streets;
    this.places = places;
    this.things = things;
    this.language = language;
    this.districts = plan.districts;
    this.memory = options.memory ?? {};
    this.tendencies = options.tendencies ?? { deeds: {}, districts: {}, spots: {}, seconds: 0 };
    this.signPhrase = options.signPhrase ?? ((word) => ({ say: word, meaning: word }));
    this.next = random(plan.seed ^ 0x6e7a11);
    for (const place of places) {
      const list = this.byKind.get(place.kind);
      if (list) list.push(place);
      else this.byKind.set(place.kind, [place]);
    }
    const doors = this.byKind.get('door') ?? [];
    const total = Math.round(POPULATION * (options.density ?? 1));
    for (let tries = 0; this.people.length < total && tries < total * 3; tries++) {
      const persona = makePersona(plan.seed, this.people.length, language);
      const home = doors.length ? doors[Math.floor(this.next() * doors.length)] : places[0];
      const lead = this.add(persona, home);
      if (persona.kind === 'parent' || persona.kind === 'friend') {
        const other = makePersona(plan.seed, this.people.length, language, persona.kind === 'parent' ? 'child' : 'friend');
        const follower = this.add(other, home);
        follower.leader = this.people.indexOf(lead);
        lead.follower = this.people.length - 1;
      }
    }
    // The day already under way: some are in, most are out somewhere.
    for (const person of this.people) {
      if (person.leader !== null) continue;
      const at = this.streets.point({ block: Math.floor(this.next() * this.streets.blocks.length), s: this.next() * 1000 });
      person.x = at.x;
      person.z = at.z;
      this.plan(person, 0);
      if (this.next() < 0.15) person.goals.push({ do: 'inside', until: 5 + this.next() * 60 });
    }
    for (const person of this.people) if (person.leader !== null) this.keepBeside(person, 1);
    // The police, out on patrol.
    for (let k = 0; k < Math.max(2, Math.round(OFFICERS * (options.density ?? 1))); k++) {
      const officer = this.add(makePersona(plan.seed, this.people.length, language, 'officer'), doors[0] ?? places[0]);
      const at = this.streets.point({ block: Math.floor(this.next() * this.streets.blocks.length), s: this.next() * 1000 });
      officer.x = at.x;
      officer.z = at.z;
      this.plan(officer, 0);
    }
    // What they have with them.
    this.people.forEach((p, id) => {
      const c = p.persona.carried;
      if (c === 'suitcase') this.give(id, this.things.add('suitcase', p.x, p.z, { owner: id, variant: id }));
      if (c === 'parcel') this.give(id, this.things.add('parcel', p.x, p.z, { owner: id }));
      if (c === 'bag') this.give(id, this.bagOfShopping(id, 1 + Math.floor(this.next() * 3)));
      if (p.persona.kind === 'child' && this.next() < 0.35) this.give(id, this.things.add('ball', p.x, p.z, { owner: id, variant: id }));
    });
  }

  private add(persona: Persona, home: Place): Person {
    const works = persona.kind === 'office' ? (this.byKind.get('door') ?? []).filter((d) => d.tall) : [];
    const person: Person = {
      persona, x: home.x, z: home.z, turn: 0, speed: 0, pose: 'stand', gesture: null, gestureUntil: 0, goals: [], hands: [], route: [], leg: 0, routeTo: '',
      needs: Object.fromEntries(NEEDS.map((n) => [n, this.next() * 0.7])) as Record<Need, number>,
      home, work: works.length ? works[Math.floor(this.next() * works.length)] : null, leader: null, follower: null, heldUntil: 0, request: null, waitingUntil: 0,
      phoneUntil: 0, nextLine: 4 + this.next() * 20, chat: Math.floor(this.next() * 6) * 2, crossing: false, mood: (persona.traits.warmth - 0.5) * 0.6,
      missing: [], reactedAt: -10, watched: 0, pace: 0.9 + persona.traits.hurry * 0.3 + (this.next() - 0.5) * 0.15, metAt: -100, restUntil: 0, restAt: 0, talkedAt: -100,
      health: 1, downUntil: 0, wallet: Math.round((persona.kind === 'office' ? 30 : persona.kind === 'tourist' ? 40 : persona.kind === 'child' ? 2 : 12) * (0.5 + this.next())), walletNoticeAt: null, punchUntil: 0,
    };
    this.people.push(person);
    return person;
  }

  // --- Things in hands. ------------------------------------------------------

  private bagOfShopping(owner: Actor, n: number): Thing {
    const bag = this.things.add('bag', 0, 0, { owner, variant: typeof owner === 'number' ? owner : 0 });
    for (let k = 0; k < n; k++) this.things.add('food', 0, 0, { owner, inside: bag.id, variant: Math.floor(this.next() * count('items')) });
    return bag;
  }

  private give(id: number, thing: Thing): void {
    thing.heldBy = id;
    thing.inside = null;
    thing.vx = thing.vy = thing.vz = 0;
    this.people[id].hands.push(thing.id);
  }

  private letGo(id: number, thing: Thing): void {
    const hands = this.people[id].hands;
    const k = hands.indexOf(thing.id);
    if (k >= 0) hands.splice(k, 1);
  }

  /** What someone carries, kg: in their hands and their bags. */
  load(id: number): number {
    let kg = 0;
    for (const t of this.people[id].hands) {
      const thing = this.things.all[t];
      kg += KINDS[thing.kind].weight;
      if (thing.kind === 'bag') for (const inner of this.things.contents(thing)) kg += KINDS[inner.kind].weight;
    }
    return kg;
  }

  /** How heavy it is for them: 1 is as much as they comfortably carry. */
  strain(id: number): number {
    return this.load(id) / this.people[id].persona.strength;
  }

  // --- Saying things. ----------------------------------------------------------

  private say(person: Person, group: Group, index: number, how: Said['how'], slots: Parameters<typeof line>[3] = {}, player?: PlayerState) {
    if (player && dist(person, player) > EARSHOT) return;
    const id = this.people.indexOf(person);
    const phrase = line(this.language, group, index, slots);
    this.lastWords.set(id, { phrase, at: this.time });
    this.events.push({ kind: 'said', said: { id, phrase, how, at: this.time } });
  }

  sayPhrase(id: number, phrase: Phrase, how: Said['how'] = 'reply'): void {
    this.lastWords.set(id, { phrase, at: this.time });
    this.events.push({ kind: 'said', said: { id, phrase, how, at: this.time } });
  }

  // --- Places and errands. -----------------------------------------------------

  private nearestOf(kind: PlaceKind, from: { x: number; z: number }, spread = 4): Place | null {
    const list = this.byKind.get(kind);
    if (!list?.length) return null;
    const sorted = [...list].sort((a, b) => dist(a, from) - dist(b, from)).slice(0, spread);
    return sorted[Math.floor(this.next() * sorted.length)];
  }

  private anyOf(kind: PlaceKind): Place | null {
    const list = this.byKind.get(kind);
    return list?.length ? list[Math.floor(this.next() * list.length)] : null;
  }

  /** Their next errand, from the most pressing need. */
  plan(person: Person, night: number): void {
    const { needs, persona } = person;
    if (night > 0.5 && persona.kind !== 'friend' && persona.kind !== 'jogger') needs.home = Math.max(needs.home, 0.6 + night * 0.3);
    const id = this.people.indexOf(person);
    // Travellers with luggage: to a parked car, or the bus.
    if (persona.kind === 'traveller' && person.hands.some((t) => this.things.all[t].kind === 'suitcase') && this.next() < 0.6) {
      const taken = new Set(this.people.flatMap((p) => p.goals.map((g) => (g.do === 'errand' ? g.errand.place.id : -1))));
      const cars = this.things.all.filter((t) => t.kind === 'car' && !t.gone && t.place && !taken.has(t.place.id));
      cars.sort((a, b) => dist(a, person) - dist(b, person));
      const car = cars[Math.floor(this.next() * Math.min(3, cars.length))];
      if (car?.place) {
        // A second suitcase: more than most carry with ease.
        if (person.hands.length < 2) this.give(id, this.things.add('suitcase', person.x, person.z, { owner: id, variant: id + 7 }));
        return this.start(person, { place: car.place, why: 'doing_car', pose: 'load', stay: 4, satisfies: 'duty' });
      }
    }
    const order = NEEDS.map((need) => ({ need, weight: needs[need] + this.next() * 0.25 })).sort((a, b) => b.weight - a.weight);
    for (const { need } of order) {
      const errand = this.errandFor(person, need);
      if (errand) return this.start(person, errand);
    }
    const bench = this.nearestOf('bench', person, 6);
    if (bench) this.start(person, { place: bench, why: 'doing_rest', pose: 'sit', stay: 10, satisfies: 'rest' });
  }

  private start(person: Person, errand: Errand) {
    const goal: Extract<Goal, { do: 'errand' }> = { do: 'errand', errand };
    // Going somewhere they don't know well: they may lose their way on it.
    if (errand.place.kind !== 'door' && person.leader === null && this.next() > person.persona.knowsCity + 0.35) goal.lostAfter = this.time + 20 + this.next() * 40;
    person.goals = [goal];
  }

  private errandFor(person: Person, need: Need): Errand | null {
    const { kind } = person.persona;
    const r = () => this.next();
    const near = (k: PlaceKind) => this.nearestOf(k, person);
    switch (need) {
      case 'thirst': {
        const place = r() < 0.7 ? near('vending') : near('cafe');
        return place && { place, why: 'doing_thirst', pose: place.kind === 'vending' ? 'browse' : 'inside', stay: place.kind === 'vending' ? 4 : 20 + r() * 30, satisfies: 'thirst' };
      }
      case 'hunger': {
        const place = near('food') ?? near('kiosk');
        return place && { place, why: 'doing_hunger', pose: place.kind === 'kiosk' ? 'browse' : 'inside', stay: place.kind === 'kiosk' ? 5 : 30 + r() * 50, satisfies: 'hunger' };
      }
      case 'rest': {
        const place = r() < 0.7 ? near('bench') : near('park');
        return place && { place, why: 'doing_rest', pose: place.kind === 'bench' ? 'sit' : 'stand', stay: 20 + r() * 40, satisfies: 'rest' };
      }
      case 'shop': {
        if (kind !== 'shopper' && kind !== 'elder' && kind !== 'parent') return null;
        const place = near('shop') ?? near('food');
        return place && { place, why: 'doing_shop', pose: 'inside', stay: 8 + r() * 25, satisfies: 'shop' };
      }
      case 'social': {
        if (kind !== 'friend' && kind !== 'student') return null;
        const place = r() < 0.4 ? near('cafe') : r() < 0.6 ? near('kiosk') : this.anyOf('square');
        return place && { place, why: 'doing_social', pose: place.kind === 'cafe' ? 'inside' : 'stand', stay: 20 + r() * 40, satisfies: 'social' };
      }
      case 'home':
        return { place: person.home, why: 'doing_home', pose: 'inside', stay: 60 + r() * 120, satisfies: 'home' };
      case 'duty':
        return this.dutyFor(person);
    }
  }

  private dutyFor(person: Person): Errand | null {
    const r = () => this.next();
    const id = this.people.indexOf(person);
    switch (person.persona.kind) {
      case 'office':
        return person.work ? { place: person.work, why: 'doing_work', pose: 'inside', stay: 60 + r() * 120, satisfies: 'duty' } : null;
      case 'student': {
        const place = this.anyOf('square');
        return place && { place, why: 'doing_school', pose: 'stand', stay: 20 + r() * 30, satisfies: 'duty' };
      }
      case 'dogwalker': {
        const place = this.nearestOf('park', person, 3) ?? this.nearestOf('bench', person, 6);
        return place && { place, why: 'doing_dog', pose: 'stand', stay: 8 + r() * 15, satisfies: 'duty' };
      }
      case 'courier': {
        // A parcel for each delivery.
        if (!person.hands.length) this.give(id, this.things.add('parcel', person.x, person.z, { owner: id }));
        const place = this.nearestOf('door', person, 12);
        return place && { place, why: 'doing_deliver', pose: 'inside', stay: 6 + r() * 6, satisfies: 'duty' };
      }
      case 'tourist': {
        const place = r() < 0.6 ? this.anyOf('square') : this.nearestOf('kiosk', person, 5);
        return place && { place, why: 'doing_sightsee', pose: 'stand', stay: 12 + r() * 20, satisfies: 'duty' };
      }
      case 'traveller': {
        const place = this.nearestOf('stop', person, 3);
        return place && { place, why: 'doing_bus', pose: 'waitBus', stay: 20 + r() * 35, satisfies: 'duty' };
      }
      case 'jogger': {
        const place = this.nearestOf('bench', { x: person.x + (r() - 0.5) * 300, z: person.z + (r() - 0.5) * 300 }, 3);
        return place && { place, why: 'doing_jog', pose: 'stand', stay: 4 + r() * 6, satisfies: 'duty' };
      }
      case 'cleaner': {
        const place = this.nearestOf(r() < 0.5 ? 'bench' : 'vending', person, 6);
        return place && { place, why: 'doing_sweep', pose: 'sweep', stay: 10 + r() * 15, satisfies: 'duty' };
      }
      case 'officer': {
        // On patrol: a square, a stop, a kiosk, standing and watching a while.
        const place = r() < 0.5 ? this.anyOf('square') : this.nearestOf(r() < 0.5 ? 'stop' : 'kiosk', { x: person.x + (r() - 0.5) * 200, z: person.z + (r() - 0.5) * 200 }, 4);
        return place && { place, why: 'doing_work', pose: 'stand', stay: 15 + r() * 25, satisfies: 'duty' };
      }
      default:
        return null;
    }
  }

  /** Why they are where they are, for "what are you doing?". */
  purpose(id: number): Doing {
    const person = this.people[id];
    const goal = top(person);
    if (goal?.do === 'lost') return 'doing_lost';
    if (goal?.do === 'fetch' && this.things.all[goal.thing]?.owner === id) return 'doing_pickup';
    if (person.leader !== null) return 'doing_social';
    const errand = person.goals.find((g): g is Extract<Goal, { do: 'errand' }> => g.do === 'errand');
    return errand?.errand.why ?? 'doing_rest';
  }

  /** A place as a phrase: a shop's sign, a district's name. */
  placePhrase(place: Place): Phrase {
    if (place.word) return this.signPhrase(place.word);
    if (place.district !== undefined) {
      const name = this.districts[place.district]?.name ?? '';
      return { say: name, meaning: name };
    }
    const word: Partial<Record<PlaceKind, Group>> = { park: 'w_park', door: 'w_home', cafe: 'w_cafe', food: 'w_food', shop: 'w_shop' };
    const thing: Partial<Record<PlaceKind, ThingKind>> = { parking: 'car', vending: 'vending', bench: 'bench', stop: 'shelter', kiosk: 'kiosk' };
    const w = word[place.kind];
    if (w) return line(this.language, w, 0);
    const t = thing[place.kind];
    return t ? thingName(t, this.language) : { say: '', meaning: 'somewhere' };
  }

  /** The place someone is looking for, if they are lost or asking the way. */
  lookingFor(id: number): Place | null {
    const person = this.people[id];
    if (person.request?.kind === 'way') return person.request.place;
    const lost = person.goals.find((g): g is Extract<Goal, { do: 'lost' }> => g.do === 'lost');
    return lost?.place ?? null;
  }

  // --- What someone thinks of the player. ----------------------------------------

  /** -3 to 3: from what happened between them, or, for a stranger, the player's name in the district. */
  opinion(id: number, district: number | null): number {
    const known = this.memory[id];
    const base = prior(this.people[id].persona, localReputation(this.tendencies, district));
    const clamp = (v: number) => Math.max(-3, Math.min(3, v));
    return known && known.met > 0 ? clamp(known.fondness + base * 0.3) : clamp((known?.fondness ?? 0) + base);
  }

  remember(id: number, change: Parameters<typeof remember>[1]): void {
    this.memory[id] = remember(this.memory[id] ?? STRANGER, change);
    this.dirty = true;
  }

  deed(deed: Deed, player: PlayerState, amount = 1): void {
    this.tendencies = record(this.tendencies, deed, player.district, amount);
    this.dirty = true;
  }

  // --- Happenings: what is seen, and the reactions. -------------------------------

  /** Something happened: counted if the player did it, and whoever sees it reacts. */
  happen(h: Omit<Happening, 'at'>, player: PlayerState): void {
    const happening: Happening = { ...h, at: this.time };
    this.happenings.push(happening);
    if (h.actor === 'player') {
      const deeds: Partial<Record<HappeningKind, Deed>> = {
        took: 'took', returned: 'returned', gave: 'gave', littered: 'littered', binned: 'binned', cleaned: 'cleaned', bumped: 'bumped', hit: 'hit', kicked: 'kicked', inRoad: 'inRoad', jumpedOn: 'jumped', waved: 'waved', knocked: 'knocked', petted: 'petted', followed: 'followed', wished: 'wished', punched: 'punched', pickpocketed: 'caught',
      };
      const d = deeds[h.what];
      if (d) this.deed(d, player);
      // Only what someone sees counts for the police (and taking what's theirs, only if they mind).
      const seen = this.around(h.x, h.z, SIGHT).some((id) => this.people[id].pose !== 'hidden');
      if (seen) this.heat += HEAT[h.what] ?? 0;
    }
    const owner = h.thing !== undefined ? this.things.all[h.thing]?.owner : null;
    for (const id of this.around(h.x, h.z, SIGHT)) {
      if (id === h.actor) continue;
      const person = this.people[id];
      if (person.pose === 'hidden') continue;
      const role: Role = h.to === id && h.what !== 'took' ? 'victim' : owner === id && (h.what === 'took' || h.what === 'returned') ? 'owner' : 'witness';
      // A witness looking away, not close, may not see it.
      const seen = role !== 'witness' || dist(person, h) < 8 || Math.cos(turnTo(person.turn, Math.atan2(h.x - person.x, h.z - person.z))) > -0.2;
      if (!seen || (role === 'witness' && this.time - person.reactedAt < 4)) continue;
      const byPlayer = h.actor === 'player';
      const again = byPlayer ? this.happenings.filter((x) => x.actor === 'player' && x.what === h.what && x.to === h.to && this.time - x.at < 60).length - 1 : 0;
      this.apply(id, react(person.persona, h.what, role, { opinion: byPlayer ? this.opinion(id, player.district) : 0, byPlayer, again, chance: this.next() }), happening, player);
    }
  }

  private apply(id: number, r: Reaction, h: Happening, player: PlayerState) {
    const person = this.people[id];
    person.reactedAt = this.time;
    if (r.say) this.say(person, r.say.group, r.say.index, 'reply', {}, player);
    if (h.actor === 'player' && r.fondness) {
      const what: Partial<Record<HappeningKind, string>> = { hit: 'threw something at me', bumped: 'ran into me', took: 'took my things', littered: 'dropped rubbish in the street', kicked: 'kicked things in the street', followed: 'followed me about' };
      this.remember(id, { fondness: r.fondness, note: r.fondness <= -0.9 ? `the player ${what[h.what] ?? h.what}` : undefined });
    }
    person.mood = Math.max(-1, Math.min(1, person.mood + r.fondness * 0.25));
    const who = h.actor;
    switch (r.act) {
      case 'approachBack':
        if (h.thing !== undefined) person.goals.push({ do: 'approach', who, request: { kind: 'back', thing: h.thing }, until: this.time + 40 });
        break;
      case 'approachScold':
        person.goals.push({ do: 'approach', who, request: { kind: 'scold', why: h.what }, until: this.time + 20 });
        break;
      case 'approachChat':
        person.goals.push({ do: 'approach', who, request: { kind: 'chat' }, until: this.time + 20 });
        break;
      case 'watch':
        person.goals.push({ do: 'watch', who, until: this.time + 5 + this.next() * 5 });
        break;
      case 'avoid':
        person.goals.push({ do: 'avoid', who, until: this.time + 15 });
        break;
      case 'flee':
        person.goals.push({ do: 'flee', who, until: this.time + 10 });
        break;
      case 'arrest':
        if (person.persona.kind === 'officer' && who === 'player') person.goals.push({ do: 'arrest', until: this.time + 60 });
        break;
      case 'waveBack':
        person.gesture = 'wave';
        person.gestureUntil = this.time + 1.5;
        break;
      case 'fetchToBin':
        if (h.thing !== undefined) person.goals.push({ do: 'fetch', thing: h.thing, then: 'bin' });
        break;
      default:
        break;
    }
  }

  private around(x: number, z: number, within: number): number[] {
    const out: number[] = [];
    const reach = Math.ceil(within / CELL);
    const [ci, cj] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        for (const id of this.cells.get(`${i},${j}`) ?? []) if (dist(this.people[id], { x, z }) < within) out.push(id);
      }
    }
    return out;
  }

  // --- What the player can do. ---------------------------------------------------

  /** Who is nearest (x, z), out in the street. */
  nearest(x: number, z: number, within: number): number | null {
    let best: number | null = null;
    let bestD = within;
    this.people.forEach((p, i) => {
      if (p.pose === 'hidden') return;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** Stopped to talk, turned to the player; 0 lets them go (with whoever walks with them). */
  hold(id: number, seconds: number): void {
    const person = this.people[id];
    const until = seconds > 0 ? this.time + seconds : 0;
    for (const p of [person, ...(person.leader !== null ? [this.people[person.leader]] : []), ...(person.follower !== null ? [this.people[person.follower]] : [])]) p.heldUntil = until;
    if (seconds <= 0) {
      person.talkedAt = this.time;
      person.watched = 0;
      // Walking off from a police officer who wasn't done: they come after the player.
      if (person.persona.kind === 'officer' && person.request?.kind === 'police') person.goals.push({ do: 'arrest', until: this.time + 40 });
      person.request = null;
      person.waitingUntil = 0;
    }
  }

  /** The player picks something up. */
  pickUp(player: PlayerState, thing: Thing): void {
    if (player.holding !== null || thing.fixed || thing.heldBy !== null || thing.gone) return;
    const owner = thing.owner;
    thing.heldBy = 'player';
    thing.inside = null;
    thing.vx = thing.vy = thing.vz = 0;
    player.holding = thing.id;
    if (KINDS[thing.kind].litter && owner !== 'player') this.happen({ what: 'cleaned', actor: 'player', x: thing.x, z: thing.z, thing: thing.id }, player);
    else if (typeof owner === 'number') {
      const p = this.people[owner];
      // They know they dropped it (or it lies at their feet): picking it up for them is helping.
      const theyKnow = p.missing.some((m) => m.thing === thing.id) || p.goals.some((g) => g.do === 'fetch' && g.thing === thing.id) || dist(p, thing) < 6;
      if (theyKnow && p.pose !== 'hidden') {
        p.missing = p.missing.filter((m) => m.thing !== thing.id);
        p.goals = p.goals.filter((g) => !(g.do === 'fetch' && g.thing === thing.id));
        this.helping.add(thing.id);
        // They wait for it, turned to the player.
        p.goals.push({ do: 'watch', who: 'player', until: this.time + 8 });
      } else this.happen({ what: 'took', actor: 'player', x: thing.x, z: thing.z, thing: thing.id, to: owner }, player);
    } else if (owner === null) thing.owner = 'player';
  }

  /** Puts down (or throws) what the player holds. */
  putDown(player: PlayerState, throwIt = false): Thing | null {
    if (player.holding === null) return null;
    const thing = this.things.all[player.holding] as Thrown;
    player.holding = null;
    const ahead = { x: Math.sin(player.facing), z: Math.cos(player.facing) };
    if (throwIt) {
      this.things.release(thing, player.x + ahead.x * 0.4, groundAt(player.x, player.z) + 1.5, player.z + ahead.z * 0.4, { x: ahead.x * 9, y: 3.5, z: ahead.z * 9 }, this.time);
      thing.thrownBy = 'player';
      this.happen({ what: 'threw', actor: 'player', x: player.x, z: player.z, thing: thing.id }, player);
    } else {
      this.things.release(thing, player.x + ahead.x * 0.5, groundAt(player.x, player.z) + 0.6, player.z + ahead.z * 0.5, { x: ahead.x * 0.3, y: 0, z: ahead.z * 0.3 }, this.time);
    }
    this.helping.delete(thing.id);
    if (KINDS[thing.kind].litter) this.happen({ what: 'littered', actor: 'player', x: player.x, z: player.z, thing: thing.id }, player);
    return thing;
  }

  /** The player hands what they hold to someone: they take it or not, and say so. */
  handTo(player: PlayerState, id: number): { taken: boolean; phrase: Phrase } {
    const person = this.people[id];
    if (player.holding === null) return { taken: false, phrase: line(this.language, 'giftNo', 0) };
    const thing = this.things.all[player.holding];
    const theirs = thing.owner === id;
    const wanted = person.request?.kind === 'thing' && person.request.want === thing.kind;
    const gift = KINDS[thing.kind].gift ?? 0;
    const need = thing.kind === 'can' ? person.needs.thirst : thing.kind === 'food' ? person.needs.hunger : 0;
    const yes = theirs || wanted || (gift > 0 && willAccept(person.persona, 'gift', { asked: 0, need: need + gift * 0.5, fondness: this.opinion(id, player.district) }).yes);
    if (!yes) return { taken: false, phrase: line(this.language, 'giftNo', 0) };
    player.holding = null;
    this.give(id, thing);
    if (theirs) {
      const carried = this.helping.delete(thing.id);
      this.happen({ what: 'returned', actor: 'player', x: person.x, z: person.z, thing: thing.id, to: id }, player);
      this.remember(id, { helped: true, note: carried ? 'the player carried my things for me' : 'the player gave me back my things' });
      this.events.push({ kind: 'helped', id, what: carried ? 'carrying their things' : 'giving back their things' });
      if (carried) this.deed('helped', player);
      person.goals = person.goals.filter((g) => !(g.do === 'approach' && g.request.kind === 'back') && g.do !== 'chase');
      person.request = null;
      // Waiting at their car for it: off they go now.
      const errand = top(person);
      if (errand?.do === 'errand' && errand.arrived && errand.errand.why === 'doing_car') errand.until = this.time + 2;
      return { taken: true, phrase: line(this.language, carried ? 'thanks' : 'gotBack', 0) };
    }
    thing.owner = id;
    this.happen({ what: 'gave', actor: 'player', x: person.x, z: person.z, thing: thing.id, to: id }, player);
    this.remember(id, { fondness: 0.6 + gift, note: `the player gave me ${thingName(thing.kind, 'en').meaning}` });
    person.mood = Math.min(1, person.mood + 0.4);
    if (wanted) {
      person.request = null;
      this.events.push({ kind: 'helped', id, what: `giving them ${thingName(thing.kind, 'en').meaning}` });
      this.deed('helped', player);
    }
    if (thing.kind === 'can' || thing.kind === 'food') person.goals.push({ do: 'consume', thing: thing.id, until: this.time + 5 });
    return { taken: true, phrase: line(this.language, 'giftYes', 0) };
  }

  /** Offering to carry something heavy for someone: they let the player, or not. */
  offerCarry(player: PlayerState, id: number, decided?: boolean): { yes: boolean; why: 'wary' | 'proud' | 'hurry' } {
    const person = this.people[id];
    const heaviest = [...person.hands].sort((a, b) => KINDS[this.things.all[b].kind].weight - KINDS[this.things.all[a].kind].weight)[0];
    const asked = (this.memory[id]?.notes.filter((n) => n.includes('offered')).length ?? 0) + (person.request?.kind === 'carry' ? 3 : 0);
    const odds = willAccept(person.persona, 'carry', { asked, need: Math.min(1, this.strain(id)), fondness: this.opinion(id, player.district) });
    const answer = decided === undefined ? odds : { yes: decided, why: odds.why };
    this.remember(id, { note: answer.yes ? 'the player offered to carry my things' : 'the player offered to help and I said no' });
    if (answer.yes && heaviest !== undefined && player.holding === null) {
      const thing = this.things.all[heaviest];
      this.letGo(id, thing);
      thing.heldBy = 'player';
      player.holding = thing.id;
      this.helping.add(thing.id);
      person.request = null;
    }
    return answer;
  }

  /** Is what the player holds carried for someone (still theirs)? */
  carriedFor(player: PlayerState): number | null {
    if (player.holding === null || !this.helping.has(player.holding)) return null;
    const owner = this.things.all[player.holding].owner;
    return typeof owner === 'number' ? owner : null;
  }

  /** Offering to take someone where they are going: they follow, or not. */
  offerGuide(player: PlayerState, id: number, decided?: boolean): boolean {
    const person = this.people[id];
    const place = this.lookingFor(id);
    if (!place) return false;
    const yes = decided ?? willAccept(person.persona, 'guide', { asked: 0, need: 0.6, fondness: this.opinion(id, player.district) }).yes;
    if (!yes) return false;
    person.goals = person.goals.filter((g) => g.do !== 'lost' && g.do !== 'approach');
    person.goals.push({ do: 'follow', who: 'player', until: this.time + 240, to: place });
    person.request = null;
    this.hold(id, 0);
    return true;
  }

  /** Stops walking with the player (shown the way no more, the hang-out over): on with their day. */
  stopFollowing(id: number, player: PlayerState): void {
    const person = this.people[id];
    const guided = person.goals.some((g) => g.do === 'follow' && g.who === 'player' && g.to);
    person.goals = person.goals.filter((g) => !(g.do === 'follow' && g.who === 'player'));
    if (guided) {
      this.remember(id, { note: 'the player started to show me the way, then stopped' });
      this.deed('declined', player, 0.5);
    }
    person.routeTo = '';
  }

  /** Walks with the player a while. */
  follow(id: number, seconds = 120): void {
    this.people[id].goals.push({ do: 'follow', who: 'player', until: this.time + seconds });
    this.hold(id, 0);
  }

  /** Somewhere else (told to, or decided in a conversation). */
  sendTo(id: number, kind: PlaceKind): boolean {
    const person = this.people[id];
    const place = kind === 'door' ? person.home : this.nearestOf(kind, person, 3);
    if (!place) return false;
    const pose: Errand['pose'] = place.kind === 'bench' ? 'sit' : ['cafe', 'food', 'door', 'shop'].includes(place.kind) ? 'inside' : 'stand';
    const why: Doing = kind === 'door' ? 'doing_home' : kind === 'bench' || kind === 'park' ? 'doing_rest' : kind === 'vending' || kind === 'cafe' ? 'doing_thirst' : kind === 'food' ? 'doing_hunger' : 'doing_shop';
    person.goals = [{ do: 'errand', errand: { place, why, pose, stay: 20 + this.next() * 30, satisfies: null } }];
    return true;
  }

  /** They give the player something they hold. */
  giveToPlayer(player: PlayerState, id: number): boolean {
    const person = this.people[id];
    if (player.holding !== null || !person.hands.length) return false;
    const thing = this.things.all[person.hands[person.hands.length - 1]];
    this.letGo(id, thing);
    thing.heldBy = 'player';
    thing.owner = 'player';
    player.holding = thing.id;
    this.remember(id, { note: `I gave the player ${thingName(thing.kind, 'en').meaning}` });
    return true;
  }

  /** The player kicks something: a ball flies, a machine may drop a can, a bin spills. Says what happened, if anything. */
  kick(player: PlayerState, thing: Thing): string | null {
    const ahead = { x: Math.sin(player.facing), z: Math.cos(player.facing) };
    if (!thing.fixed) {
      const round = KINDS[thing.kind].round;
      thing.vx = ahead.x * (round ? 9 : 4);
      thing.vz = ahead.z * (round ? 9 : 4);
      thing.vy = round ? 3 : 1;
      (thing as Thrown).thrownBy = 'player';
      this.events.push({ kind: 'sound', sound: thing.kind === 'empty' || thing.kind === 'can' ? 'can' : 'thud', x: thing.x, z: thing.z });
      // A child's ball kicked back to them is playing, not mischief.
      if (!(thing.kind === 'ball' && typeof thing.owner === 'number')) this.happen({ what: 'kicked', actor: 'player', x: thing.x, z: thing.z, thing: thing.id }, player);
      return null;
    }
    this.happen({ what: 'kicked', actor: 'player', x: thing.x, z: thing.z, thing: thing.id }, player);
    this.events.push({ kind: 'sound', sound: thing.kind === 'lamp' || thing.kind === 'bin' || thing.kind === 'vending' || thing.kind === 'light' ? 'clang' : 'thud', x: thing.x, z: thing.z });
    if (thing.kind === 'vending') {
      thing.count++;
      if (this.next() < 0.15) {
        this.things.add('can', thing.x + Math.sin(thing.turn) * 0.6, thing.z + Math.cos(thing.turn) * 0.6, { y: 0.6, variant: Math.floor(this.next() * 4), vx: Math.sin(thing.turn), vz: Math.cos(thing.turn), vy: 1 });
        return 'A can drops out.';
      }
      return null;
    }
    if (thing.kind === 'bin') {
      const n = 2 + Math.floor(this.next() * 3);
      for (let k = 0; k < n; k++) {
        const a = this.next() * Math.PI * 2;
        this.things.add(this.next() < 0.5 ? 'wrapper' : 'empty', thing.x, thing.z, { y: 0.7, vx: Math.sin(a) * 2, vz: Math.cos(a) * 2, vy: 1.5 });
      }
      this.happen({ what: 'littered', actor: 'player', x: thing.x, z: thing.z }, player);
      return 'The bin tips over, and its rubbish spills out.';
    }
    return thing.kind === 'tree' ? 'A few leaves come down.' : null;
  }

  /** What the player holds, into a bin. */
  bin(player: PlayerState, bin: Thing): void {
    if (player.holding === null) return;
    const thing = this.things.all[player.holding];
    player.holding = null;
    thing.gone = true;
    thing.heldBy = null;
    bin.count++;
    this.helping.delete(thing.id);
    const theirs = typeof thing.owner === 'number';
    this.happen({ what: theirs ? 'took' : 'binned', actor: 'player', x: bin.x, z: bin.z, thing: thing.id, to: theirs ? (thing.owner as number) : undefined }, player);
    this.events.push({ kind: 'sound', sound: 'can', x: bin.x, z: bin.z });
  }

  /** The player knocks on a door: whoever lives there and is in comes out. */
  knock(player: PlayerState, door: Thing): string | null {
    this.events.push({ kind: 'sound', sound: 'knock', x: door.x, z: door.z });
    const id = this.people.findIndex((p) => p.home === door.place && top(p)?.do === 'inside' && p.leader === null);
    if (id < 0) {
      this.deed('knocked', player);
      return 'No one answers.';
    }
    const person = this.people[id];
    person.goals.pop();
    person.x = door.x;
    person.z = door.z;
    person.pose = 'stand';
    person.turn = Math.atan2(player.x - door.x, player.z - door.z);
    // Back in after.
    person.goals.unshift({ do: 'inside', until: this.time + 60 });
    this.cells.set('door', [id]);
    this.happen({ what: 'knocked', actor: 'player', x: door.x, z: door.z, to: id }, player);
    const opened = top(person);
    if (opened?.do !== 'approach') person.goals.push({ do: 'approach', who: 'player', request: { kind: 'chat' }, until: this.time + 15 });
    return null;
  }

  /** The player pets someone's dog: its owner decides what they make of it. */
  pet(player: PlayerState, id: number): void {
    this.deed('petted', player);
    const h: Happening = { what: 'petted', actor: 'player', x: player.x, z: player.z, to: id, at: this.time };
    this.apply(id, react(this.people[id].persona, 'petted', 'owner', { opinion: this.opinion(id, player.district), byPlayer: true, again: 0, chance: this.next() }), h, player);
  }

  /** The player waves: whoever sees it may wave back. */
  wave(player: PlayerState): void {
    this.happen({ what: 'waved', actor: 'player', x: player.x, z: player.z }, player);
  }

  /** A coin in the fountain. */
  wish(player: PlayerState, fountain: Thing): void {
    this.things.add('coin', player.x, player.z, { y: groundAt(player.x, player.z) + 1.2, vx: (fountain.x - player.x) * 0.8, vz: (fountain.z - player.z) * 0.8, vy: 3 });
    this.events.push({ kind: 'sound', sound: 'coin', x: fountain.x, z: fountain.z });
    this.happen({ what: 'wished', actor: 'player', x: player.x, z: player.z }, player);
  }

  /** Bought from a machine or a kiosk: into the player's hands. */
  bought(player: PlayerState, kind: ThingKind, variant: number): Thing | null {
    if (player.holding !== null) return null;
    const thing = this.things.add(kind, player.x, player.z, { owner: 'player', heldBy: 'player', variant });
    player.holding = thing.id;
    this.deed('bought', player);
    return thing;
  }

  /** The player drinks or eats what they hold: what's left is rubbish in their hand. */
  consume(player: PlayerState): ThingKind | null {
    if (player.holding === null) return null;
    const thing = this.things.all[player.holding];
    if (thing.kind !== 'can' && thing.kind !== 'food') return null;
    const was = thing.kind;
    thing.kind = was === 'can' ? 'empty' : 'wrapper';
    return was;
  }

  /** Waiting at a stop: the bus comes after a while. */
  waitForBus(player: PlayerState, stop: Thing): void {
    player.waitingBus = { stop: stop.id, since: this.time };
  }

  /** The player landed on something (from the scene). */
  landedOn(player: PlayerState, thing: Thing): void {
    if (thing.kind === 'bench') this.happen({ what: 'jumpedOn', actor: 'player', x: thing.x, z: thing.z, thing: thing.id }, player);
  }

  // --- Plans from outside (the director, the language model). -----------------------

  /** Someone starts doing these (the first first). */
  push(id: number, goals: Goal[]): void {
    const person = this.people[id];
    for (let k = goals.length - 1; k >= 0; k--) person.goals.push(goals[k]);
    this.hold(id, 0);
  }

  /** They put their request to the player, standing before them. */
  ask(id: number, request: Request, player: PlayerState): void {
    const person = this.people[id];
    person.request = request;
    person.waitingUntil = this.time + 12;
    person.turn = Math.atan2(player.x - person.x, player.z - person.z);
    const slot = request.kind === 'thing' ? { thing: thingName(request.want, this.language) } : request.kind === 'way' ? { place: this.placePhrase(request.place) } : {};
    const group: Group | null =
      request.kind === 'carry' ? 'askCarry'
        : request.kind === 'way' ? 'lostAsk'
          : request.kind === 'thing' ? 'askThing'
            : request.kind === 'back' ? 'giveBack'
              : request.kind === 'yours' ? 'found'
                : request.kind === 'chat' ? 'chat'
                  : request.kind === 'regular' ? 'regular'
                    : request.kind === 'scold' ? (request.why === 'littered' ? 'litter' : request.why === 'hit' ? 'hit' : 'bump')
                      : request.kind === 'police' ? 'police'
                        : null;
    if (request.kind === 'say') this.sayPhrase(id, request.phrase);
    else if (group) this.say(person, group, 0, 'reply', slot);
    this.events.push({ kind: 'invite', id });
  }

  /** The town's clock (the scene's time). */
  get now(): number {
    return this.time;
  }

  /** What the player did lately near someone, in a few English words each (for the language model). */
  recentNear(id: number): string[] {
    const p = this.people[id];
    const words: Partial<Record<HappeningKind, string>> = {
      took: 'picked up something that wasn’t theirs', returned: 'gave something back to its owner', gave: 'gave someone something', littered: 'dropped rubbish in the street', binned: 'put rubbish in a bin',
      cleaned: 'picked up rubbish', bumped: 'ran into someone', hit: 'hit someone with something they threw', kicked: 'kicked things in the street', threw: 'threw something', inRoad: 'stood in the road',
      jumpedOn: 'jumped on a bench', waved: 'waved', knocked: 'knocked at a door', petted: 'petted a dog', followed: 'followed someone about', wished: 'tossed a coin in the fountain',
    };
    return this.happenings
      .filter((h) => h.actor === 'player' && Math.hypot(h.x - p.x, h.z - p.z) < SIGHT && this.time - h.at < 90)
      .map((h) => `${words[h.what] ?? h.what}${h.to === id ? ' (to you)' : ''}`)
      .slice(-5);
  }

  // --- Every frame. -------------------------------------------------------------

  step(ctx: StepContext): void {
    this.time = ctx.time;
    const { dt, player } = ctx;
    this.cells.clear();
    this.people.forEach((p, i) => {
      if (p.pose === 'hidden') return;
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
      const here = this.cells.get(key);
      if (here) here.push(i);
      else this.cells.set(key, [i]);
    });
    for (let id = 0; id < this.people.length; id++) {
      const person = this.people[id];
      for (const need of NEEDS) person.needs[need] = Math.min(1, person.needs[need] + ((GROWTH[person.persona.kind]?.[need] ?? 0.03) / 60) * dt);
      person.mood += ((person.persona.traits.warmth - 0.5) * 0.6 - person.mood) * dt * 0.01;
      if (person.leader !== null) this.stepFollower(id, person, ctx);
      else this.stepPerson(id, person, ctx);
      for (const t of person.hands) {
        const thing = this.things.all[t];
        thing.x = person.x;
        thing.z = person.z;
        thing.y = KERB;
        thing.turn = person.turn;
      }
    }
    this.stepThings(ctx);
    this.stepPlayer(ctx);
    this.stepPolice(ctx);
    this.carsBack();
    spend(this.tendencies, dt, player.district, this.spot(player));
    while (this.happenings.length && this.time - this.happenings[0].at > 60) this.happenings.shift();
  }

  /** The police: cooling down, or an officer sent to have a word. */
  private stepPolice(ctx: StepContext) {
    const { time, dt, player } = ctx;
    this.heat = Math.max(0, this.heat - (COOLING / 60) * dt);
    if (this.heat < WANTED || this.officerOn !== null) return;
    let best: number | null = null;
    let bestD = Infinity;
    this.people.forEach((p, id) => {
      if (p.persona.kind !== 'officer' || p.pose === 'hidden' || p.request) return;
      const d = dist(p, player);
      if (d < bestD) [best, bestD] = [id, d];
    });
    if (best === null) return;
    this.officerOn = best;
    const last = [...this.happenings].reverse().find((h) => h.actor === 'player' && HEAT[h.what]);
    // Far off: they come quickly (as if called).
    if (bestD > 120) {
      const near = this.streets.point(this.streets.nearest(player.x + 40, player.z + 40));
      this.people[best].x = near.x;
      this.people[best].z = near.z;
    }
    this.people[best].goals.push({ do: 'approach', who: 'player', request: { kind: 'police', why: last?.what ?? 'kept' }, until: time + 90 });
  }

  /** Talking to the police: sorry (a warning, the first time), paying the fine, or giving back what isn't theirs. What the officer says, and the fine if any. */
  police(player: PlayerState, id: number, answer: 'sorry' | 'pay' | 'giveBack'): { phrase: Phrase; fine: number; done: boolean } {
    const officer = this.people[id];
    const fine = Math.round(10 + this.heat * 4);
    const settle = () => {
      this.heat = 0;
      this.officerOn = null;
      officer.request = null;
    };
    if (answer === 'giveBack' && player.holding !== null) {
      const thing = this.things.all[player.holding];
      if (typeof thing.owner === 'number') {
        // The officer takes it back to its owner.
        player.holding = null;
        this.give(id, thing);
        officer.goals.push({ do: 'bring', thing: thing.id, to: thing.owner });
        this.heat = Math.max(0, this.heat - 3);
        if (this.heat < WANTED) settle();
        return { phrase: line(this.language, 'policeThanks', 0), fine: 0, done: this.heat < WANTED };
      }
    }
    if (answer === 'sorry' && this.heat < 6 && !this.tendencies.deeds.fined) {
      settle();
      this.deed('warned', player);
      return { phrase: line(this.language, 'policeWarn', 0), fine: 0, done: true };
    }
    if (answer === 'pay') {
      settle();
      this.deed('fined', player);
      return { phrase: line(this.language, 'policeThanks', 0), fine, done: true };
    }
    return { phrase: line(this.language, 'policeFine', 0), fine, done: false };
  }

  /** Someone hurt (by the player or in a fight): knocked down if it's hard enough, what they hold dropped. */
  private hurt(id: number, damage: number, by: Actor, player: PlayerState) {
    const p = this.people[id];
    p.health = Math.max(0, p.health - damage);
    if (p.health < 0.4 || this.next() < 0.25) {
      p.downUntil = this.time + 2.5 + (1 - p.health) * 4;
      this.drop(id, 0.8);
      if (p.health <= 0) {
        // Badly hurt: an ambulance takes them (back later).
        p.goals = [{ do: 'away', until: this.time + 180 }];
        this.heat += 2;
      }
    }
    void by;
    void player;
  }

  private hurtPlayer(player: PlayerState, damage: number) {
    player.health = Math.max(0, player.health - damage);
    this.events.push({ kind: 'hurt', damage });
    if (player.health <= 0) {
      // Knocked out: they wake up at the hospital.
      this.events.push({ kind: 'hospital', why: 'fight' });
      player.health = 1;
      for (const p of this.people) p.goals = p.goals.filter((g) => !(g.do === 'fight' && g.who === 'player'));
    }
  }

  /** The player punches someone: they're hurt, and they (and whoever sees it) react as who they are. */
  punch(player: PlayerState, id: number): void {
    const p = this.people[id];
    const { pride, trust, warmth } = p.persona.traits;
    this.hurt(id, 0.22 + this.next() * 0.1, 'player', player);
    this.events.push({ kind: 'sound', sound: 'thud', x: p.x, z: p.z });
    this.happen({ what: 'punched', actor: 'player', x: p.x, z: p.z, to: id }, player);
    this.remember(id, { fondness: -2.5, note: 'the player punched me' });
    p.heldUntil = 0;
    p.request = null;
    if (p.pose === 'hidden' || p.health <= 0) return;
    const strong = p.persona.kind !== 'child' && p.persona.age < 60 && p.persona.strength > 14;
    p.goals = p.goals.filter((g) => g.do !== 'fight' && g.do !== 'flee');
    if (p.persona.kind === 'officer') p.goals.push({ do: 'arrest', until: this.time + 60 });
    else if (strong && pride > 0.55 && p.health > 0.5) {
      this.say(p, 'fight', 0, 'reply', {}, player);
      p.goals.push({ do: 'fight', who: 'player', until: this.time + 25 });
    } else if (trust < 0.45 || p.persona.kind === 'child' || p.persona.age > 65) {
      this.say(p, 'help', 0, 'reply', {}, player);
      p.goals.push({ do: 'flee', who: 'player', until: this.time + 12 });
    } else {
      this.say(p, warmth > 0.5 ? 'ow' : 'callPolice', 0, 'reply', {}, player);
      p.goals.push({ do: 'flee', who: 'player', until: this.time + 6 });
    }
  }

  /** The player tries to pick someone's pocket: best from behind, while they're busy. What they got (0 if caught or nothing). */
  pickpocket(player: PlayerState, id: number): number {
    const p = this.people[id];
    const behind = Math.cos(turnTo(p.turn, Math.atan2(player.x - p.x, player.z - p.z))) < -0.2;
    const busy = this.time < p.phoneUntil || p.pose === 'talk' || p.pose === 'browse' || p.speed > 0.8;
    const chance = 0.25 + (behind ? 0.35 : 0) + (busy ? 0.2 : 0) - (1 - p.persona.traits.trust) * 0.25 - (p.persona.kind === 'officer' ? 0.6 : 0);
    this.deed('stole', player);
    if (this.next() < chance) {
      const amount = p.wallet;
      p.wallet = 0;
      // They'll notice later, or never (an empty pocket).
      if (amount > 0) p.walletNoticeAt = this.time + 20 + this.next() * 60;
      if (amount > 0) this.events.push({ kind: 'stole', amount });
      return amount;
    }
    // Caught in the act.
    this.say(p, 'thief', 0, 'reply', {}, player);
    this.happen({ what: 'pickpocketed', actor: 'player', x: p.x, z: p.z, to: id }, player);
    this.remember(id, { fondness: -3, note: 'the player tried to pick my pocket' });
    const strong = p.persona.kind !== 'child' && p.persona.age < 60 && p.persona.traits.pride > 0.5;
    if (p.persona.kind === 'officer') p.goals.push({ do: 'arrest', until: this.time + 60 });
    else if (strong) p.goals.push({ do: 'fight', who: 'player', until: this.time + 20 });
    else p.goals.push({ do: 'flee', who: 'player', until: this.time + 8 });
    return 0;
  }

  /** Hit by a car (from the traffic): to the hospital. */
  hitByCar(player: PlayerState): void {
    this.events.push({ kind: 'hospital', why: 'car' });
    this.deed('hurt', player);
    for (const id of this.around(player.x, player.z, SIGHT)) {
      if (this.people[id].persona.traits.warmth > 0.4 && this.next() < 0.5) this.say(this.people[id], 'danger', 0, 'reply', {}, player);
    }
    player.roadSince = null;
  }

  /** Asks the player the way to a kind of place (the language model's "ask_way"): the nearest one. */
  askWay(id: number, kind: PlaceKind, player: PlayerState): boolean {
    const place = this.nearestOf(kind, this.people[id], 2);
    if (!place) return false;
    const person = this.people[id];
    person.request = { kind: 'way', place };
    person.waitingUntil = this.time + 60;
    const errand = person.goals.find((g): g is Extract<Goal, { do: 'errand' }> => g.do === 'errand');
    if (errand) errand.errand = { ...errand.errand, place };
    void player;
    return true;
  }

  /** What the player is doing for someone now, for the tracker: whom, what, and where to. */
  tasks(player: PlayerState): { id: number; kind: 'carry' | 'guide' | 'back'; place: Place | null; thing: ThingKind | null }[] {
    const out: { id: number; kind: 'carry' | 'guide' | 'back'; place: Place | null; thing: ThingKind | null }[] = [];
    const carried = this.carriedFor(player);
    if (carried !== null) {
      const errand = this.people[carried].goals.find((g): g is Extract<Goal, { do: 'errand' }> => g.do === 'errand');
      out.push({ id: carried, kind: 'carry', place: errand?.errand.place ?? null, thing: this.things.all[player.holding!].kind });
    }
    this.people.forEach((p, id) => {
      const follow = p.goals.find((g): g is Extract<Goal, { do: 'follow' }> => g.do === 'follow' && g.who === 'player' && !!g.to);
      if (follow?.to) out.push({ id, kind: 'guide', place: follow.to, thing: null });
      if (p.request?.kind === 'back' && player.holding === p.request.thing) out.push({ id, kind: 'back', place: null, thing: this.things.all[p.request.thing].kind });
    });
    return out;
  }

  /** The bench, machine, stop or fountain where the player lingers. */
  private spot(player: PlayerState): number | null {
    if (player.speed > 0.3) return null;
    const near = this.things.near(player.x, player.z, 2.2, (t) => t.kind === 'bench' || t.kind === 'vending' || t.kind === 'shelter' || t.kind === 'fountain' || t.kind === 'kiosk');
    return near[0]?.id ?? null;
  }

  private stepThings(ctx: StepContext) {
    const { player } = ctx;
    if (player.holding !== null) {
      const t = this.things.all[player.holding];
      t.x = player.x;
      t.z = player.z;
      t.turn = player.facing;
    }
    for (const { thing } of this.things.step(ctx.dt)) {
      if (thing.kind !== 'ball' || !Things.inRoad(thing) || typeof thing.owner !== 'number') continue;
      // A child's ball in the road: their parent shouts.
      const leader = this.people[thing.owner].leader;
      if (leader !== null) this.say(this.people[leader], 'danger', 1, 'reply', {}, player);
    }
    // Something thrown that hits someone.
    for (const t of this.things.portable as Thrown[]) {
      if (t.thrownBy === undefined || t.heldBy !== null) continue;
      if (Math.hypot(t.vx, t.vz) < 2) {
        delete t.thrownBy;
        continue;
      }
      if (t.y - KERB > 2) continue;
      const hit = this.around(t.x, t.z, 0.6).find((id) => id !== t.thrownBy);
      if (hit === undefined) continue;
      const by = t.thrownBy;
      t.vx *= -0.2;
      t.vz *= -0.2;
      delete t.thrownBy;
      this.events.push({ kind: 'sound', sound: 'thud', x: t.x, z: t.z });
      this.happen({ what: 'hit', actor: by, x: t.x, z: t.z, thing: t.id, to: hit }, player);
      this.drop(hit, 0.5);
    }
  }

  /** The player among them: bumping into people, in the road, close behind someone, waiting for the bus. */
  private stepPlayer(ctx: StepContext) {
    const { player, dt, time } = ctx;
    player.health = Math.min(1, player.health + dt * 0.015);
    const closest = this.nearest(player.x, player.z, 0.6);
    // Running into someone (not walking past them) knocks them.
    if (closest !== null && player.speed > 6.5 && time - this.people[closest].reactedAt > 2) {
      this.happen({ what: 'bumped', actor: 'player', x: this.people[closest].x, z: this.people[closest].z, to: closest }, player);
      this.drop(closest, 0.35 + Math.min(0.4, this.strain(closest) * 0.3));
    }
    if (groundAt(player.x, player.z) < KERB / 2) {
      if (player.roadSince === null) player.roadSince = time;
      else if (time - player.roadSince > 2.5 && time - player.roadSince - dt <= 2.5 && greenFor(time) !== null) {
        this.happen({ what: 'inRoad', actor: 'player', x: player.x, z: player.z }, player);
        this.events.push({ kind: 'sound', sound: 'honk', x: player.x, z: player.z });
      }
    } else player.roadSince = null;
    // Time spent around people counts (a face they know), a second at a time.
    if (Math.floor(time) !== Math.floor(time - dt)) for (const id of this.around(player.x, player.z, 8)) if (this.people[id].persona.kind !== 'officer') this.remember(id, { near: 1 });
    for (const id of this.around(player.x, player.z, 4)) {
      const p = this.people[id];
      const behind = Math.cos(turnTo(p.turn, Math.atan2(player.x - p.x, player.z - p.z))) < -0.3;
      // Tailing: close behind them while they walk, the player walking too; not someone they just talked to.
      const tailing = dist(p, player) < 3.5 && p.speed > 0.3 && behind && player.speed > 0.5 && time - p.talkedAt > 30;
      const near = dist(p, player) < 2.5 && time - p.talkedAt > 30;
      p.watched = tailing || near ? p.watched + dt : Math.max(0, p.watched - dt * 2);
      if (p.watched > 20 && tailing && time - p.reactedAt > 20 && p.leader === null) {
        p.watched = 0;
        this.happen({ what: 'followed', actor: 'player', x: p.x, z: p.z, to: id }, player);
      }
    }
    if (player.waitingBus) {
      const stop = this.things.all[player.waitingBus.stop];
      if (dist(stop, player) > 4) player.waitingBus = null;
      else if (time - player.waitingBus.since > 8) {
        player.waitingBus = null;
        this.events.push({ kind: 'bus' });
        // Whoever waits there gets on too.
        for (const id of this.around(stop.x, stop.z, 5)) {
          const g = top(this.people[id]);
          if (g?.do === 'errand' && g.errand.pose === 'waitBus' && g.arrived) this.people[id].goals.push({ do: 'away', until: time + 40 + this.next() * 80 });
        }
      }
    }
  }

  /** They may drop what they carry (a bag spills); noticed at once, or later. */
  private drop(id: number, chance: number) {
    const person = this.people[id];
    if (!person.hands.length || this.next() > chance) return;
    const thing = this.things.all[person.hands[Math.floor(this.next() * person.hands.length)]];
    this.letGo(id, thing);
    const a = person.turn + (this.next() - 0.5) * 1.5;
    this.things.release(thing, person.x, groundAt(person.x, person.z) + 0.9, person.z, { x: Math.sin(a) * 1.2, y: 0.5, z: Math.cos(a) * 1.2 }, this.time);
    const spilled = thing.kind === 'bag' ? this.things.spill(thing, this.time, this.next) : [];
    const attentive = 1 - person.persona.traits.hurry * 0.7;
    const noticeAt = this.time + (this.next() < attentive ? 1.5 + this.next() * 1.5 : 15 + this.next() * 40);
    for (const t of [thing, ...spilled]) person.missing.push({ thing: t.id, noticeAt });
  }

  private stepFollower(id: number, person: Person, ctx: StepContext) {
    const leader = this.people[person.leader!];
    if (leader.pose === 'hidden') {
      person.pose = 'hidden';
      return;
    }
    if (person.pose === 'hidden') this.keepBeside(person, 1);
    if (ctx.time < person.heldUntil) {
      this.faceToward(person, ctx.player, ctx.dt, 6);
      person.pose = 'talk';
      person.speed = 0;
      return;
    }
    // A child with a ball plays while the parent stands.
    if (person.persona.kind === 'child') {
      const ball = this.things.portable.find((t) => t.kind === 'ball' && t.owner === id && !t.gone);
      if (ball && ball.heldBy === id && leader.speed < 0.2 && this.next() < ctx.dt * 0.3) {
        this.letGo(id, ball);
        this.things.release(ball, person.x, groundAt(person.x, person.z) + 0.3, person.z, { x: Math.sin(person.turn) * 4, y: 1, z: Math.cos(person.turn) * 4 }, ctx.time);
        return;
      }
      if (ball && ball.heldBy === null && dist(ball, person) < 30) {
        if (this.steer(id, person, ball.x, ball.z, 2.2, ctx) < 0.6) this.give(id, ball);
        return;
      }
    }
    this.keepBeside(person, ctx.dt);
    person.pose = leader.pose === 'sit' ? 'stand' : leader.pose;
  }

  /** Beside whoever they walk with, a little behind, on their left. */
  private keepBeside(person: Person, dt: number) {
    const leader = this.people[person.leader!];
    const side = { x: -Math.cos(leader.turn), z: Math.sin(leader.turn) };
    const wantX = leader.x + side.x * 0.75 - Math.sin(leader.turn) * 0.25;
    const wantZ = leader.z + side.z * 0.75 - Math.cos(leader.turn) * 0.25;
    const k = Math.min(1, dt * 5);
    const [ox, oz] = [person.x, person.z];
    person.x += (wantX - person.x) * k;
    person.z += (wantZ - person.z) * k;
    person.speed = dt > 0 ? Math.hypot(person.x - ox, person.z - oz) / dt : 0;
    const facing = leader.speed > 0.2 ? leader.turn : Math.atan2(leader.x - person.x, leader.z - person.z);
    person.turn += turnTo(person.turn, facing) * k;
  }

  private faceToward(person: Person, at: { x: number; z: number }, dt: number, rate = 4) {
    person.turn += turnTo(person.turn, Math.atan2(at.x - person.x, at.z - person.z)) * Math.min(1, dt * rate);
  }

  private stepPerson(id: number, person: Person, ctx: StepContext) {
    const { time, dt, player } = ctx;
    // Knocked down: on the ground a while, then up, slowly.
    if (time < person.downUntil) {
      person.pose = 'down';
      person.speed = 0;
      return;
    }
    if (person.health < 1) person.health = Math.min(1, person.health + dt * 0.01);
    // Their wallet gone: noticed now.
    if (person.walletNoticeAt !== null && time > person.walletNoticeAt) {
      person.walletNoticeAt = null;
      this.say(person, 'wallet', 0, 'mutter', {}, player);
      person.mood = Math.max(-1, person.mood - 0.6);
      // Reported: the police look out a little more.
      this.heat += 0.5;
    }
    if (time < person.heldUntil) {
      person.pose = 'talk';
      person.speed = 0;
      this.faceToward(person, player, dt, 5);
      return;
    }
    // Waiting for the player's answer; they give up after a while.
    if (person.request && person.waitingUntil > 0) {
      if (time < person.waitingUntil && dist(person, player) < 6) {
        person.pose = 'talk';
        person.speed = 0;
        this.faceToward(person, player, dt, 5);
        return;
      }
      // Walked off from the police: they come after the player.
      if (person.request.kind === 'police') {
        this.say(person, 'policeStop', 0, 'reply', {}, player);
        person.goals.push({ do: 'arrest', until: time + 40 });
      }
      person.request = null;
      person.waitingUntil = 0;
      person.mood -= 0.1;
    }
    this.stepMissing(id, person, ctx);
    const goal = top(person);
    if (!goal) {
      this.plan(person, ctx.night);
      return;
    }
    if (this.stepGoal(id, person, goal, ctx)) {
      const k = person.goals.lastIndexOf(goal);
      if (k >= 0) person.goals.splice(k, 1);
    }
    this.notice(id, person, ctx);
    this.chatter(person, ctx);
    this.idle(person, ctx);
  }

  /** What they lost sight of, now noticed: back for it, or after whoever has it. */
  private stepMissing(id: number, person: Person, ctx: StepContext) {
    const { time, player } = ctx;
    let said = false;
    for (let k = person.missing.length - 1; k >= 0; k--) {
      const m = person.missing[k];
      if (time < m.noticeAt) continue;
      person.missing.splice(k, 1);
      const thing = this.things.all[m.thing];
      if (thing.gone || thing.heldBy === id || thing.inside !== null) continue;
      if (thing.heldBy === 'player') {
        person.goals.push({ do: 'approach', who: 'player', request: { kind: 'back', thing: thing.id }, until: time + 40 });
        continue;
      }
      if (thing.heldBy !== null || dist(thing, person) > 120) {
        this.say(person, 'missing', 0, 'mutter', {}, player);
        person.mood -= 0.3;
        continue;
      }
      if (!said) this.say(person, this.next() < 0.5 ? 'spill' : 'missing', this.next() < 0.5 ? 0 : 1, 'mutter', {}, player);
      said = true;
      person.goals.push({ do: 'fetch', thing: thing.id, then: 'keep' });
    }
  }

  /** A goal's step; true once it's done. */
  private stepGoal(id: number, person: Person, goal: Goal, ctx: StepContext): boolean {
    const { time, dt, player } = ctx;
    switch (goal.do) {
      case 'inside':
      case 'away':
        person.pose = 'hidden';
        person.speed = 0;
        if (time < goal.until) return false;
        person.pose = 'stand';
        if (goal.do === 'away') {
          const stop = this.nearestOf('stop', person, 6) ?? person.home;
          person.x = stop.x;
          person.z = stop.z;
        }
        return true;
      case 'errand':
        return this.stepErrand(id, person, goal, ctx);
      case 'stay':
        person.speed = 0;
        person.pose = goal.pose;
        if (goal.face !== undefined) person.turn += turnTo(person.turn, goal.face) * Math.min(1, dt * 4);
        return time >= goal.until;
      case 'walkTo':
        return this.steer(id, person, goal.x, goal.z, this.pace(id), ctx) < 0.3;
      case 'fetch': {
        const thing = this.things.all[goal.thing];
        if (thing.gone || thing.heldBy !== null || thing.inside !== null) return true;
        if (this.steer(id, person, thing.x, thing.z, this.pace(id) * 1.1, ctx) > 0.7) return false;
        person.pose = 'crouch';
        person.speed = 0;
        goal.crouchedAt ??= time;
        // One thing at a time, not in a blink.
        if (time - goal.crouchedAt < 1.8 + (person.persona.age > 60 ? 1.2 : 0) + (person.persona.seed * 0.8)) return false;
        const bag = person.hands.map((t) => this.things.all[t]).find((t) => t.kind === 'bag');
        if (bag && thing.kind !== 'bag' && thing.owner === id) {
          thing.inside = bag.id;
          thing.vx = thing.vy = thing.vz = 0;
        } else if (person.hands.length < 2) this.give(id, thing);
        else return true;
        const k = person.goals.lastIndexOf(goal);
        if (goal.then === 'bin') person.goals.splice(k, 0, { do: 'bin', thing: thing.id });
        else if (goal.then === 'return' && thing.owner !== id && thing.owner !== null) person.goals.splice(k, 0, { do: 'bring', thing: thing.id, to: thing.owner });
        if (KINDS[thing.kind].litter && thing.owner !== id && goal.then === 'bin') this.happen({ what: 'cleaned', actor: id, x: person.x, z: person.z, thing: thing.id }, player);
        return true;
      }
      case 'bring': {
        const thing = this.things.all[goal.thing];
        if (thing.heldBy !== id) return true;
        const to = goal.to === 'player' ? player : this.people[goal.to];
        if (goal.to !== 'player' && (to as Person).pose === 'hidden') return true;
        goal.giveUpAt ??= time + 60;
        if (this.steer(id, person, to.x, to.z, this.pace(id) * 1.2, ctx) > REACH) return time > goal.giveUpAt;
        if (goal.to === 'player') {
          this.ask(id, { kind: 'yours', thing: thing.id }, player);
          return true;
        }
        this.letGo(id, thing);
        this.give(goal.to, thing);
        this.say(person, 'found', 0, 'reply', {}, player);
        this.say(this.people[goal.to], 'thanks', 0, 'reply', {}, player);
        this.people[goal.to].mood += 0.3;
        return true;
      }
      case 'bin': {
        const thing = this.things.all[goal.thing];
        if (thing.heldBy !== id) return true;
        const bin = this.things.near(person.x, person.z, 60, (t) => t.kind === 'bin')[0];
        if (!bin) {
          this.letGo(id, thing);
          this.things.release(thing, person.x, groundAt(person.x, person.z) + 0.8, person.z);
          return true;
        }
        if (this.steer(id, person, bin.x, bin.z, this.pace(id), ctx) > 0.9) return false;
        this.letGo(id, thing);
        thing.gone = true;
        thing.heldBy = null;
        bin.count++;
        return true;
      }
      case 'consume': {
        person.speed = 0;
        person.pose = 'drink';
        if (time < goal.until) return false;
        const thing = this.things.all[goal.thing];
        if (thing.heldBy !== id) return true;
        thing.kind = thing.kind === 'can' ? 'empty' : thing.kind === 'food' ? 'wrapper' : thing.kind;
        if (thing.kind === 'empty') person.needs.thirst = 0;
        else person.needs.hunger = Math.max(0, person.needs.hunger - 0.5);
        // Tidy: to a bin. Careless: right here.
        if (person.persona.traits.tidy > 0.3) person.goals.splice(person.goals.lastIndexOf(goal), 0, { do: 'bin', thing: thing.id });
        else {
          this.letGo(id, thing);
          this.things.release(thing, person.x, groundAt(person.x, person.z) + 0.9, person.z, { x: 0.3, y: 0, z: 0.3 }, time);
          this.happen({ what: 'littered', actor: id, x: person.x, z: person.z, thing: thing.id }, player);
        }
        return true;
      }
      case 'approach': {
        if (time > goal.until) return true;
        const to = goal.who === 'player' ? player : this.people[goal.who];
        if (goal.who !== 'player' && (to as Person).pose === 'hidden') return true;
        const d = this.steer(id, person, to.x, to.z, this.pace(id) * (goal.request.kind === 'back' ? 1.6 : 1), ctx);
        if (d > REACH + 0.2) {
          // The player runs off with their things: after them.
          if (goal.request.kind === 'back' && goal.who === 'player' && d > 10 && player.speed > 3) {
            this.say(person, 'stop', 0, 'reply', {}, player);
            person.goals.splice(person.goals.lastIndexOf(goal), 1, { do: 'chase', thing: goal.request.thing, until: time + 25 });
          }
          return false;
        }
        if (goal.who === 'player') this.ask(id, goal.request, player);
        else if (goal.request.kind === 'way') {
          // Between two of them: asked the way, and shown.
          const other = this.people[goal.who];
          this.say(person, 'lostAsk', 0, 'reply', { place: this.placePhrase(goal.request.place) }, player);
          this.say(other, 'point', 0, 'reply', {}, player);
          other.gesture = 'wave';
          other.gestureUntil = time + 1.5;
          other.goals.push({ do: 'stay', pose: 'talk', until: time + 2.5, face: Math.atan2(person.x - other.x, person.z - other.z) });
          person.goals = person.goals.filter((g) => g.do !== 'lost');
        } else this.say(person, 'greet', 0, 'reply', {}, player);
        return true;
      }
      case 'chase': {
        const thing = this.things.all[goal.thing];
        if (thing.heldBy !== 'player' || time > goal.until) {
          if (thing.heldBy === 'player') {
            this.remember(id, { fondness: -2, note: 'the player ran off with my things' });
            this.deed('kept', player);
            person.mood -= 0.6;
          }
          return true;
        }
        if (this.steer(id, person, player.x, player.z, Math.min(6, this.pace(id) * 2.4), ctx) < REACH) {
          this.ask(id, { kind: 'back', thing: thing.id }, player);
          return true;
        }
        if (this.next() < dt * 0.3) this.say(person, 'stop', 0, 'reply', {}, player);
        return false;
      }
      case 'follow': {
        const target = goal.who === 'player' ? player : this.people[goal.who];
        if (goal.to && dist(person, goal.to) < 12) {
          this.say(person, 'lostThanks', 0, 'reply', {}, player);
          this.remember(id, { fondness: 1.5, helped: true, note: 'the player showed me the way' });
          this.deed('guided', player);
          this.events.push({ kind: 'helped', id, what: 'showing them the way' });
          const errand = person.goals.find((g): g is Extract<Goal, { do: 'errand' }> => g.do === 'errand');
          if (errand) {
            errand.errand = { ...errand.errand, place: goal.to };
            delete errand.lostAfter;
          }
          return true;
        }
        if (time > goal.until || dist(person, target) > 45) {
          if (goal.to) this.say(person, 'lostGiveUp', 0, 'reply', {}, player);
          return true;
        }
        const facing = goal.who === 'player' ? player.facing : (target as Person).turn;
        const wantX = target.x - Math.sin(facing) * 1.6;
        const wantZ = target.z - Math.cos(facing) * 1.6;
        const gap = Math.hypot(wantX - person.x, wantZ - person.z);
        if (gap > 0.4) this.steer(id, person, wantX, wantZ, Math.min(6, gap * 1.6 + 0.5), ctx);
        else {
          person.speed = 0;
          person.pose = 'stand';
          this.faceToward(person, target, dt);
        }
        return false;
      }
      case 'watch': {
        const target = goal.who === 'player' ? player : this.people[goal.who];
        person.speed = 0;
        person.pose = 'look';
        this.faceToward(person, target, dt, 5);
        return time > goal.until;
      }
      case 'avoid': {
        const target = goal.who === 'player' ? player : this.people[goal.who];
        if (time > goal.until || dist(person, target) > 10) return true;
        const away = Math.atan2(person.x - target.x, person.z - target.z);
        this.steer(id, person, person.x + Math.sin(away) * 4, person.z + Math.cos(away) * 4, this.pace(id) * 1.4, ctx);
        return false;
      }
      case 'lost': {
        person.speed = 0;
        person.pose = 'look';
        person.turn += Math.sin(time * 0.7 + person.persona.seed * 10) * dt * 0.8;
        if (!goal.asked && time > goal.until - 35) {
          goal.asked = true;
          // Asks whoever is near and seems to know the city: maybe the player, more so if they're known to be kind.
          const others = this.around(person.x, person.z, 14).filter((o) => o !== id && this.people[o].leader === null && this.people[o].persona.knowsCity > 0.6 && this.people[o].pose !== 'hidden');
          const kind = localReputation(this.tendencies, player.district).kind;
          if (dist(player, person) < 14 && (this.next() < 0.4 + kind || !others.length)) person.goals.push({ do: 'approach', who: 'player', request: { kind: 'way', place: goal.place }, until: time + 20 });
          else if (others.length) person.goals.push({ do: 'approach', who: others[0], request: { kind: 'way', place: goal.place }, until: time + 20 });
          return false;
        }
        if (this.next() < dt * 0.1) this.say(person, 'lost', Math.floor(this.next() * count('lost')), 'mutter', {}, player);
        if (time > goal.until) {
          // Found it on their phone after all.
          const errand = person.goals.find((g): g is Extract<Goal, { do: 'errand' }> => g.do === 'errand');
          if (errand) delete errand.lostAfter;
          return true;
        }
        return false;
      }
      case 'drop':
        this.drop(id, 1);
        return true;
      case 'fight': {
        const target = goal.who === 'player' ? player : this.people[goal.who];
        // Beaten, or it's over: they stop.
        if (time > goal.until || person.health < 0.35 || dist(person, target) > 18 || (goal.who === 'player' && player.health <= 0)) return true;
        if (this.steer(id, person, target.x, target.z, this.pace(id) * 2.2, ctx) > 1.1) return false;
        person.speed = 0;
        this.faceToward(person, target, dt, 8);
        goal.nextHit ??= time + 0.6;
        if (time < goal.nextHit) {
          person.pose = 'stand';
          return false;
        }
        goal.nextHit = time + 1.1 + this.next() * 0.8;
        person.punchUntil = time + 0.35;
        person.pose = 'punch';
        this.events.push({ kind: 'sound', sound: 'thud', x: target.x, z: target.z });
        if (goal.who === 'player') {
          // Not every punch lands.
          if (this.next() < 0.7) this.hurtPlayer(player, 0.08 + person.persona.strength / 300);
        } else this.hurt(goal.who, 0.15, id, player);
        return false;
      }
      case 'flee': {
        const from = goal.who === 'player' ? player : this.people[goal.who];
        if (time > goal.until || dist(person, from) > 30) return true;
        const away = Math.atan2(person.x - from.x, person.z - from.z);
        this.steer(id, person, person.x + Math.sin(away) * 6, person.z + Math.cos(away) * 6, Math.min(5, this.pace(id) * 2.6), ctx);
        return false;
      }
      case 'arrest': {
        if (time > goal.until || this.heat <= 0) {
          if (this.officerOn === id) this.officerOn = null;
          return true;
        }
        if (this.steer(id, person, player.x, player.z, 5.8, ctx) > REACH) {
          if (this.next() < dt * 0.3) this.say(person, 'policeStop', 0, 'reply', {}, player);
          return false;
        }
        this.say(person, 'policeArrest', 0, 'reply', {}, player);
        this.events.push({ kind: 'arrested', fine: Math.round(30 + this.heat * 5) });
        this.deed('arrested', player);
        this.heat = 0;
        this.officerOn = null;
        return true;
      }
      case 'present': {
        if (time > goal.until || !person.hands.length) return true;
        if (this.steer(id, person, player.x, player.z, this.pace(id), ctx) > REACH) return false;
        if (player.holding !== null) return time > goal.until - 20;
        this.say(person, 'p_gift', 0, 'reply', {}, player);
        this.giveToPlayer(player, id);
        return true;
      }
      case 'talk': {
        const other = goal.with === 'player' ? player : this.people[goal.with];
        person.speed = 0;
        person.pose = 'talk';
        this.faceToward(person, other, dt);
        if (typeof goal.with === 'number' && this.next() < dt * 0.25) this.say(this.next() < 0.5 ? person : this.people[goal.with], 'pairs', person.chat++, 'pair', {}, player);
        return time > goal.until;
      }
    }
  }

  private stepErrand(id: number, person: Person, goal: Extract<Goal, { do: 'errand' }>, ctx: StepContext): boolean {
    const { time } = ctx;
    const { errand } = goal;
    if (goal.lostAfter !== undefined && time > goal.lostAfter && !goal.arrived) {
      goal.lostAfter = time + 1e6;
      person.goals.push({ do: 'lost', place: errand.place, until: time + 55 + this.next() * 25, asked: false });
      person.routeTo = '';
      return false;
    }
    if (!goal.arrived) {
      if (!this.walkRoute(id, person, errand.place, ctx)) return false;
      goal.arrived = true;
      person.turn = errand.place.face;
      goal.until = time + errand.stay;
      this.arrive(id, person, errand);
      return false;
    }
    person.speed = 0;
    person.pose = errand.pose === 'inside' ? 'hidden' : errand.pose === 'load' ? 'crouch' : errand.pose === 'sweep' ? 'sweep' : errand.pose;
    if (errand.pose === 'sweep' && person.persona.kind === 'cleaner' && this.next() < ctx.dt) {
      const litter = this.things.near(person.x, person.z, 25, (t) => KINDS[t.kind].litter === true && t.heldBy === null && t.inside === null)[0];
      if (litter) person.goals.push({ do: 'fetch', thing: litter.id, then: 'bin' });
    }
    if (time < (goal.until ?? 0)) return false;
    if (errand.satisfies) person.needs[errand.satisfies] = 0;
    return this.leave(id, person, goal, ctx);
  }

  /** Arrived: what the place does with their things. */
  private arrive(id: number, person: Person, errand: Errand) {
    if (errand.pose === 'inside') {
      // A delivered parcel stays inside; the shopping goes home.
      for (const t of [...person.hands]) {
        const thing = this.things.all[t];
        if ((errand.why === 'doing_deliver' && thing.kind === 'parcel') || (errand.why === 'doing_home' && (thing.kind === 'bag' || thing.kind === 'food' || thing.kind === 'newspaper'))) {
          this.letGo(id, thing);
          thing.gone = true;
          for (const inner of this.things.contents(thing)) inner.gone = true;
        }
      }
    }
    if (errand.place.kind === 'vending' && person.hands.length < 2) {
      this.give(id, this.things.add('can', person.x, person.z, { owner: id, variant: Math.floor(this.next() * 4) }));
      this.events.push({ kind: 'sound', sound: 'can', x: person.x, z: person.z });
    }
    if (errand.place.kind === 'kiosk' && person.hands.length < 2) {
      const what: ThingKind = person.persona.age > 60 && this.next() < 0.5 ? 'newspaper' : 'food';
      this.give(id, this.things.add(what, person.x, person.z, { owner: id, variant: Math.floor(this.next() * count('items')) }));
    }
  }

  /** Leaving: shopping bagged, a drink to finish, the car loaded and off. True if the errand is over. */
  private leave(id: number, person: Person, goal: Extract<Goal, { do: 'errand' }>, ctx: StepContext): boolean {
    const { time, player } = ctx;
    const { errand } = goal;
    if (errand.why === 'doing_shop') {
      const bag = person.hands.map((t) => this.things.all[t]).find((t) => t.kind === 'bag');
      if (bag) for (let k = 0; k < 1 + Math.floor(this.next() * 3); k++) this.things.add('food', 0, 0, { owner: id, inside: bag.id, variant: Math.floor(this.next() * count('items')) });
      else if (person.hands.length < 2) this.give(id, this.bagOfShopping(id, 2 + Math.floor(this.next() * 3)));
    }
    const snack = person.hands.map((t) => this.things.all[t]).find((t) => (t.kind === 'can' || t.kind === 'food' || t.kind === 'newspaper') && t.owner === id);
    if (snack && snack.kind !== 'newspaper') person.goals.unshift({ do: 'consume', thing: snack.id, until: time + 4 + this.next() * 4 });
    if (errand.why !== 'doing_car') return true;
    // Their other suitcase is with the player: they wait for it.
    const still = [...this.helping].find((t) => this.things.all[t].owner === id);
    if (still !== undefined && dist(player, person) < 40 && time - (goal.until ?? time) < 60) {
      goal.until = time + 3;
      person.pose = 'look';
      this.faceToward(person, player, ctx.dt);
      return false;
    }
    if (still !== undefined) {
      this.helping.delete(still);
      this.remember(id, { fondness: -2, note: 'the player walked off with my suitcase' });
      this.deed('kept', player);
      this.events.push({ kind: 'note', text: 'They drove off without the suitcase you were carrying for them.' });
    }
    for (const t of [...person.hands]) {
      const thing = this.things.all[t];
      this.letGo(id, thing);
      thing.gone = true;
    }
    const car = this.things.all.find((t) => t.kind === 'car' && t.place === errand.place) as Car | undefined;
    const back = time + 90 + this.next() * 120;
    if (car) {
      car.gone = true;
      car.leaving = time;
      car.back = back;
    }
    person.goals.unshift({ do: 'away', until: back - 5 });
    // Back from their trip with their luggage.
    this.give(id, this.things.add('suitcase', person.x, person.z, { owner: id, variant: id }));
    return true;
  }

  /** Cars that drove off come back. */
  private carsBack(): void {
    for (const t of this.things.all as Car[]) {
      if (t.kind === 'car' && t.gone && t.back !== undefined && this.time > t.back) {
        t.gone = false;
        delete t.leaving;
        delete t.back;
      }
    }
  }

  /** What they notice of their own accord: something dropped, rubbish, someone they know. */
  private notice(id: number, person: Person, ctx: StepContext) {
    const { time, player } = ctx;
    if (person.pose === 'hidden' || top(person)?.do !== 'errand' || this.next() > ctx.dt * 2) return;
    const { warmth, tidy } = person.persona.traits;
    if (warmth > 0.6 && tidy > 0.4 && person.hands.length < 2) {
      const found = this.things.near(person.x, person.z, 4, (t) => t.heldBy === null && t.inside === null && t.owner !== null && t.owner !== id && !KINDS[t.kind].litter && time - t.since > 3)[0];
      if (found && found.owner !== null) {
        const owner = found.owner === 'player' ? player : this.people[found.owner];
        const ownerFetching = typeof found.owner === 'number' && this.people[found.owner].goals.some((g) => g.do === 'fetch' && g.thing === found.id);
        if (dist(owner, person) < 35 && !ownerFetching) {
          person.goals.push({ do: 'fetch', thing: found.id, then: 'return' });
          return;
        }
      }
    }
    if (tidy > 0.85 && person.hands.length < 2) {
      const litter = this.things.near(person.x, person.z, 2.5, (t) => KINDS[t.kind].litter === true && t.heldBy === null && t.inside === null)[0];
      if (litter) {
        person.goals.push({ do: 'fetch', thing: litter.id, then: 'bin' });
        return;
      }
    }
    if (time - person.metAt > 120 && person.follower === null) {
      for (const o of this.around(person.x, person.z, 2.5)) {
        const other = this.people[o];
        if (o === id || other.leader !== null || other.follower !== null || time - other.metAt < 120) continue;
        const know = other.home === person.home || (other.work !== null && other.work === person.work);
        if (!know || top(other)?.do !== 'errand') continue;
        const until = time + 6 + this.next() * 8;
        person.metAt = other.metAt = time;
        person.goals.push({ do: 'talk', with: o, until });
        other.goals.push({ do: 'talk', with: id, until });
        this.say(person, 'greet', 2, 'pair', {}, player);
        break;
      }
    }
  }

  /** How fast they walk now: kind, hurry, mood, load. */
  private pace(id: number): number {
    const person = this.people[id];
    const burden = 1 / (1 + Math.max(0, this.strain(id) - 0.6) * 1.4);
    return KIND_SPEED[person.persona.kind] * person.pace * burden * (person.mood < -0.4 ? 1.12 : 1);
  }

  /** Towards (x, z), round what is solid and round other people. The distance left. */
  private steer(id: number, person: Person, x: number, z: number, pace: number, ctx: StepContext): number {
    const { dt } = ctx;
    const dx = x - person.x;
    const dz = z - person.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) {
      person.speed = 0;
      return 0;
    }
    const step = Math.min(d, pace * dt);
    let mx = (dx / d) * step;
    let mz = (dz / d) * step;
    const [px, pz] = this.space(id, person, ctx.player);
    mx += px * dt;
    mz += pz * dt;
    const to = ctx.solids ? ctx.solids.move(person.x, person.z, mx, mz, 0.3) : { x: person.x + mx, z: person.z + mz };
    person.speed = dt > 0 ? Math.hypot(to.x - person.x, to.z - person.z) / dt : 0;
    person.x = to.x;
    person.z = to.z;
    person.turn += turnTo(person.turn, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
    person.pose = 'walk';
    return Math.hypot(x - person.x, z - person.z);
  }

  /** A push away from others too close, and from the player. */
  private space(id: number, person: Person, player: PlayerState): [number, number] {
    let px = 0;
    let pz = 0;
    for (const o of this.around(person.x, person.z, SPACE)) {
      if (o === id || o === person.follower || o === person.leader) continue;
      const other = this.people[o];
      const d = dist(person, other);
      if (d < 1e-3) continue;
      px += ((person.x - other.x) / d) * (SPACE - d) * 2.5;
      pz += ((person.z - other.z) / d) * (SPACE - d) * 2.5;
    }
    // Round the player, gently: they step aside, they aren't pushed.
    const dp = dist(person, player);
    if (dp < 0.9 && dp > 1e-3) {
      px += ((person.x - player.x) / dp) * (0.9 - dp) * 1.2;
      pz += ((person.z - player.z) / dp) * (0.9 - dp) * 1.2;
    }
    return [px, pz];
  }

  /** Along the pavements to a place, waiting for the lights; true once there. */
  private walkRoute(id: number, person: Person, place: Place, ctx: StepContext): boolean {
    const key = String(place.id);
    if (person.routeTo !== key) {
      const from = this.streets.nearest(person.x, person.z);
      person.route = [this.streets.point(from), ...this.streets.route(from, place.at), { x: place.x, z: place.z }];
      person.leg = 0;
      person.routeTo = key;
    }
    const wp = person.route[person.leg];
    if (!wp) {
      person.routeTo = '';
      return true;
    }
    const { dt, time } = ctx;
    // Too heavy: a rest every so often, and a sigh; heavy things slip.
    const strain = this.strain(id);
    if (strain > 1) {
      if (person.restAt === 0) person.restAt = time + 6 + this.next() * 6;
      if (time > person.restAt) {
        person.restUntil = time + 2 + this.next() * 2 + (strain - 1) * 2;
        person.restAt = person.restUntil + 6 + this.next() * 8;
        this.say(person, 'heavy', Math.floor(this.next() * 2), 'mutter', {}, ctx.player);
      }
      if (time < person.restUntil) {
        person.pose = 'rest';
        person.speed = 0;
        return false;
      }
      if (this.next() < dt * 0.004 * (strain - 1) * (1 + person.persona.traits.hurry)) this.drop(id, 1);
    } else person.restAt = 0;
    if (wp.cross && !person.crossing) {
      if (!this.mayCross(wp.cross, time)) {
        person.pose = 'look';
        person.speed = 0;
        this.faceToward(person, wp, dt, 5);
        return false;
      }
      person.crossing = true;
    }
    if (this.steer(id, person, wp.x, wp.z, this.pace(id), ctx) < 0.35) {
      person.leg++;
      person.crossing = false;
    }
    return false;
  }

  private mayCross(axis: Axis, time: number): boolean {
    return greenFor(time) !== axis;
  }

  /** Phone calls and conversations as they go about. */
  private chatter(person: Person, ctx: StepContext) {
    const { time, player } = ctx;
    if (time < person.nextLine || person.pose === 'hidden') return;
    const near = dist(person, player) < EARSHOT;
    if (person.follower !== null) {
      const group = person.persona.kind === 'parent' ? 'child' : 'pairs';
      const speaker = person.chat % 2 === 0 ? (group === 'child' ? this.people[person.follower] : person) : group === 'child' ? person : this.people[person.follower];
      if (near) this.say(speaker, group, person.chat, 'pair');
      person.chat = (person.chat + 1) % count(group);
      person.nextLine = time + (person.chat % 2 === 1 ? 2.6 + this.next() * 1.5 : 10 + this.next() * 14);
      return;
    }
    if (time < person.phoneUntil) {
      if (near) this.say(person, 'phone', 1 + Math.floor(this.next() * 8), 'phone');
      person.nextLine = time + 4 + this.next() * 5;
      if (person.phoneUntil - time < 4) {
        if (near) this.say(person, 'phone', 9, 'phone');
        person.phoneUntil = 0;
        person.nextLine = time + 30 + this.next() * 60;
      }
      return;
    }
    const phones = ['office', 'student', 'friend', 'shopper', 'courier', 'traveller', 'tourist', 'parent'].includes(person.persona.kind);
    if (phones && this.next() < 0.25 + person.persona.traits.chatty * 0.4 && person.pose !== 'sit' && person.hands.length < 2) {
      person.phoneUntil = time + 18 + this.next() * 30;
      if (near) this.say(person, 'phone', 0, 'phone');
      person.nextLine = time + 3 + this.next() * 3;
      return;
    }
    person.nextLine = time + 20 + this.next() * 40;
  }

  /** Habits while standing: phone, watch, a stretch, a yawn; a look at whoever lingers close. */
  private idle(person: Person, ctx: StepContext) {
    const { time, dt, player, night } = ctx;
    if (time > person.gestureUntil) person.gesture = null;
    if (person.speed > 0.2 || !['stand', 'look', 'waitBus', 'browse', 'sit'].includes(person.pose)) return;
    if (dist(person, player) < 4 && person.watched > 2) {
      // The curious look at them; the wary look away.
      const away = person.persona.traits.trust < 0.35;
      person.turn += turnTo(person.turn, Math.atan2(player.x - person.x, player.z - person.z) + (away ? Math.PI * 0.7 : 0)) * Math.min(1, dt * 2);
    }
    if (person.gesture || this.next() > dt * 0.08) return;
    const r = this.next();
    const gesture: Gesture = night > 0.5 && r < 0.3 ? 'yawn' : r < 0.35 ? 'phone' : r < 0.55 ? 'watch' : r < 0.7 ? 'stretch' : 'lookAround';
    person.gesture = gesture;
    person.gestureUntil = time + (gesture === 'phone' ? 5 + this.next() * 6 : 2 + this.next() * 1.5);
  }

  /** Everyone the cars must not hit: those on the road. */
  onRoad(out: { x: number; z: number }[]): void {
    for (const p of this.people) if (p.crossing) out.push(p);
  }
}
