import type { Phrase } from '../encounters';
import { random } from '../../random';
import type { CityPlan } from '../plan';
import { greenFor } from '../traffic';
import type { CitySolids } from '../walk';
import { count, line } from './lines';
import type { Doing, Group } from './lines';
import type { Axis, Streets, Waypoint } from './paths';
import { makePersona } from './persona';
import type { Kind, Persona } from './persona';
import type { Place, PlaceKind } from './places';

/**
 * The people of the city, going about their day. Each has needs that grow
 * (thirst, hunger, rest, company, errands, work, home) and picks where to go
 * from the most pressing: a vending machine, a shop, a bench, their work,
 * home. They walk the pavements, wait for the lights, go in and come out.
 *
 * Some have something to deal with that the player can help with: luggage to
 * carry to a car, shopping dropped on the pavement, or the way to somewhere.
 * Left alone, they manage by themselves. Whether they let the player help
 * depends on who they are (willAccept).
 *
 * What they say (on the phone, to each other, to themselves) comes out as
 * events, for the scene to show and voice. Pure but for time, which the
 * scene passes in; deterministic for a seed.
 */

export type Need = 'thirst' | 'hunger' | 'rest' | 'social' | 'shop' | 'duty' | 'home';
const NEEDS: Need[] = ['thirst', 'hunger', 'rest', 'social', 'shop', 'duty', 'home'];

/** What they are doing now: how they stand and move. */
export type Activity =
  | 'walk'
  | 'stand'
  | 'sit'
  | 'browse'
  | 'inside'
  | 'waitLight'
  | 'waitBus'
  | 'rest'
  | 'load'
  | 'crouch'
  | 'lost'
  | 'talk'
  | 'sweep'
  | 'gone';

export interface Errand {
  place: Place;
  why: Doing;
  /** There: how, and for how long (s). */
  pose: 'stand' | 'sit' | 'inside' | 'browse' | 'waitBus' | 'sweep';
  stay: number;
  satisfies: Need | null;
}

export type Situation =
  | {
      kind: 'luggage';
      car: Place;
      /** What became of the player's help. */
      help: 'none' | 'declined' | 'carrying' | 'delivered';
      asked: number;
      nextRest: number;
      waitingSince: number | null;
    }
  | { kind: 'spill'; items: { x: number; z: number; item: number }[]; byPlayer: number; asked: number; declined: boolean; nextPick: number }
  | { kind: 'lost'; goal: Place; asked: number; declined: boolean; guided: boolean; giveUpAt: number };

export interface Person {
  persona: Persona;
  x: number;
  z: number;
  turn: number;
  /** m/s now. */
  speed: number;
  activity: Activity;
  route: Waypoint[];
  leg: number;
  errand: Errand | null;
  until: number;
  needs: Record<Need, number>;
  home: Place;
  work: Place | null;
  /** Walking beside this one (a friend, a child with a parent). */
  leader: number | null;
  follower: number | null;
  following: 'player' | null;
  heldUntil: number;
  situation: Situation | null;
  /** On the phone until then. */
  phoneUntil: number;
  /** When they next say something of their own. */
  nextLine: number;
  /** Which line of a conversation comes next. */
  chat: number;
  /** Keeping to the right: how far off the middle of the pavement. */
  off: number;
  /** On the road, crossing: the cars stop for them. */
  crossing: boolean;
  /** When they last greeted the player in passing. */
  noddedAt: number;
  /** How much they go faster or slower than their kind. */
  pace: number;
}

/** Something said, for the scene to show and voice. */
export interface Said {
  id: number;
  phrase: Phrase;
  /** To whom: on the phone, to the one beside them, to themselves, to the player. */
  how: 'phone' | 'pair' | 'mutter' | 'reply' | 'nod';
  at: number;
}

export type TownEvent =
  | { kind: 'said'; said: Said }
  /** A lost person you guided got there. */
  | { kind: 'arrived'; id: number }
  /** Helped with their things, they thank you. */
  | { kind: 'helped'; id: number; what: 'luggage' | 'spill' | 'lost' }
  /** Gave up waiting for the suitcase you carried off: it goes with them. */
  | { kind: 'gaveUp'; id: number };

/** What the player is doing with the people. */
export interface PlayerState {
  x: number;
  z: number;
  facing: number;
  /** A suitcase of someone's, to the car. */
  carrying: { id: number } | null;
}

export interface StepContext {
  time: number;
  dt: number;
  player: PlayerState;
  /** 0 by day, 1 at night. */
  night: number;
  solids: CitySolids | null;
}

const KIND_SPEED: Record<Kind, number> = {
  office: 1.45, student: 1.3, elder: 0.85, parent: 1.15, child: 1.15, dogwalker: 1.05, courier: 1.8, tourist: 1.05, traveller: 1.1, shopper: 1.2, jogger: 3.3, friend: 1.2, cleaner: 0.7,
};
/** How fast each need grows, per minute, by kind (1 is pressing). */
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
};
const POPULATION = 210;
/** Only what is said this near the player is said at all (m). */
const EARSHOT = 32;
const HOLD_FACE = 1.8;

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How likely someone lets the player help, and why they'd say no. Pure. */
export function willAccept(
  persona: Persona,
  what: 'carry' | 'spill' | 'guide' | 'drink',
  options: { asked: number; need: number; fondness: number },
): { yes: boolean; why: 'wary' | 'proud' | 'hurry' } {
  const { warmth, trust, pride, hurry } = persona.traits;
  const score = 0.25 + trust * 0.4 + warmth * 0.15 - pride * (what === 'drink' ? 0.2 : 0.45) - (what === 'guide' ? 0 : hurry * 0.1) + options.need * 0.3 + options.asked * 0.22 + options.fondness * 0.08;
  const bar = 0.45 + (persona.seed - 0.5) * 0.2;
  const why = 1 - trust >= pride && 1 - trust >= hurry ? 'wary' : pride >= hurry ? 'proud' : 'hurry';
  return { yes: score > bar, why };
}

export class Town {
  readonly people: Person[] = [];
  readonly events: TownEvent[] = [];
  /** Parked cars, by their place: away while someone drives off in it. */
  readonly cars = new Map<number, { place: Place; away: boolean; leaving: number | null; back: number }>();
  private readonly next: () => number;
  private readonly byKind = new Map<PlaceKind, Place[]>();
  private time = 0;
  private readonly language: string;
  private readonly districts: CityPlan['districts'];
  private readonly signPhrase: (word: string) => Phrase;

  readonly streets: Streets;
  readonly places: Place[];

  constructor(plan: Pick<CityPlan, 'seed' | 'districts'>, streets: Streets, places: Place[], language: string, options: { density?: number; signPhrase?: (word: string) => Phrase } = {}) {
    this.streets = streets;
    this.places = places;
    this.language = language;
    this.districts = plan.districts;
    this.signPhrase = options.signPhrase ?? ((word) => ({ say: word, meaning: word }));
    this.next = random(plan.seed ^ 0x6e7a11);
    for (const place of places) {
      const list = this.byKind.get(place.kind);
      if (list) list.push(place);
      else this.byKind.set(place.kind, [place]);
      if (place.kind === 'parking') this.cars.set(place.id, { place, away: false, leaving: null, back: 0 });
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
    // Start the day already under way: some are in, most are out somewhere.
    for (const person of this.people) {
      if (person.leader !== null) continue;
      const at = this.streets.point({ block: Math.floor(this.next() * this.streets.blocks.length), s: this.next() * 1000 });
      this.place(person, at.x, at.z);
      this.plan(person);
      if (this.next() < 0.15) this.goInside(person, 5 + this.next() * 60);
    }
    for (const person of this.people) if (person.leader !== null) this.keepBeside(person, 1);
  }

  private add(persona: Persona, home: Place): Person {
    const needs = Object.fromEntries(NEEDS.map((n) => [n, this.next() * 0.7])) as Record<Need, number>;
    const works = persona.kind === 'office' ? (this.byKind.get('door') ?? []).filter((d) => d.tall) : [];
    const person: Person = {
      persona,
      x: home.x,
      z: home.z,
      turn: 0,
      speed: 0,
      activity: 'stand',
      route: [],
      leg: 0,
      errand: null,
      until: 0,
      needs,
      home,
      work: works.length ? works[Math.floor(this.next() * works.length)] : null,
      leader: null,
      follower: null,
      following: null,
      heldUntil: 0,
      situation: null,
      phoneUntil: 0,
      nextLine: 4 + this.next() * 20,
      chat: Math.floor(this.next() * 6) * 2,
      off: 0.35 + this.next() * 0.7,
      crossing: false,
      noddedAt: -100,
      pace: 0.9 + persona.traits.hurry * 0.3 + (this.next() - 0.5) * 0.15,
    };
    this.people.push(person);
    return person;
  }

  private place(person: Person, x: number, z: number) {
    person.x = x;
    person.z = z;
  }

  private say(person: Person, group: Group, index: number, how: Said['how'], slots: Parameters<typeof line>[3] = {}) {
    this.events.push({ kind: 'said', said: { id: this.people.indexOf(person), phrase: line(this.language, group, index, slots), how, at: this.time } });
  }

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

  /** Where to go next, from the most pressing need. */
  private choose(person: Person, night: number): Errand | null {
    const { persona, needs } = person;
    const r = () => this.next();
    // Night: home comes first for most.
    if (night > 0.5 && persona.kind !== 'friend' && persona.kind !== 'jogger') needs.home = Math.max(needs.home, 0.6 + night * 0.3);
    const order = NEEDS.map((need) => ({ need, weight: needs[need] + r() * 0.25 })).sort((a, b) => b.weight - a.weight);
    for (const { need } of order) {
      const errand = this.errandFor(person, need);
      if (errand) return errand;
    }
    const anywhere = this.anyOf('bench');
    return anywhere ? { place: anywhere, why: 'doing_rest', pose: 'sit', stay: 10, satisfies: 'rest' } : null;
  }

  private errandFor(person: Person, need: Need): Errand | null {
    const { kind } = person.persona;
    const r = () => this.next();
    const near = (k: PlaceKind) => this.nearestOf(k, person);
    switch (need) {
      case 'thirst': {
        const place = r() < 0.7 ? near('vending') : near('cafe');
        return place && { place, why: 'doing_thirst', pose: place.kind === 'vending' ? 'browse' : 'inside', stay: place.kind === 'vending' ? 5 : 20 + r() * 30, satisfies: 'thirst' };
      }
      case 'hunger': {
        const place = near('food') ?? near('kiosk');
        return place && { place, why: 'doing_hunger', pose: place.kind === 'kiosk' ? 'browse' : 'inside', stay: 30 + r() * 50, satisfies: 'hunger' };
      }
      case 'rest': {
        const place = r() < 0.7 ? near('bench') : near('park');
        return place && { place, why: 'doing_rest', pose: place.kind === 'bench' ? 'sit' : 'stand', stay: 20 + r() * 40, satisfies: 'rest' };
      }
      case 'shop': {
        if (kind !== 'shopper' && kind !== 'elder' && kind !== 'parent') return null;
        const place = near('shop') ?? near('food');
        return place && { place, why: 'doing_shop', pose: r() < 0.5 ? 'inside' : 'browse', stay: 8 + r() * 25, satisfies: 'shop' };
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
        // Round a few blocks and back.
        const place = this.nearestOf('bench', { x: person.x + (r() - 0.5) * 300, z: person.z + (r() - 0.5) * 300 }, 3);
        return place && { place, why: 'doing_jog', pose: 'stand', stay: 4 + r() * 6, satisfies: 'duty' };
      }
      case 'cleaner': {
        const place = this.nearestOf(r() < 0.5 ? 'bench' : 'vending', person, 6);
        return place && { place, why: 'doing_sweep', pose: 'sweep', stay: 10 + r() * 15, satisfies: 'duty' };
      }
      default:
        return null;
    }
  }

  /** The next errand, and the way there; maybe with something to deal with. */
  plan(person: Person, night = 0): void {
    const errand = this.choose(person, night);
    person.situation = null;
    if (!errand) return;
    const { kind } = person.persona;
    // Leaving with luggage, to a parked car.
    if (kind === 'traveller' && this.next() < 0.55) {
      const free = [...this.cars.values()].filter((c) => !c.away && !this.people.some((p) => p.situation?.kind === 'luggage' && p.situation.car.id === c.place.id));
      free.sort((a, b) => dist(a.place, person) - dist(b.place, person));
      const car = free[Math.floor(this.next() * Math.min(3, free.length))];
      if (car) {
        this.go(person, { place: car.place, why: 'doing_car', pose: 'stand', stay: 0, satisfies: 'duty' });
        person.situation = { kind: 'luggage', car: car.place, help: 'none', asked: 0, nextRest: this.time + 6 + this.next() * 6, waitingSince: null };
        return;
      }
    }
    this.go(person, errand);
    // On the way, some lose their way.
    if ((kind === 'tourist' && this.next() < 0.3) || (kind === 'courier' && this.next() < 0.12)) {
      person.situation = { kind: 'lost', goal: errand.place, asked: 0, declined: false, guided: false, giveUpAt: 0 };
      // Lost a little way along.
      person.route = person.route.slice(0, Math.max(1, Math.ceil(person.route.length / 3)));
    }
  }

  private go(person: Person, errand: Errand) {
    person.errand = errand;
    const from = this.streets.nearest(person.x, person.z);
    person.route = [this.streets.point(from), ...this.streets.route(from, errand.place.at), { x: errand.place.x, z: errand.place.z }];
    person.leg = 0;
    person.activity = 'walk';
  }

  private goInside(person: Person, seconds: number) {
    person.activity = 'inside';
    person.until = this.time + seconds;
    person.route = [];
    if (person.follower !== null) {
      const f = this.people[person.follower];
      f.activity = 'inside';
    }
  }

  /** Where they are going, if anywhere, for talk: the place and why. */
  purpose(id: number): Doing {
    const person = this.people[id];
    const s = person.situation;
    if (s?.kind === 'luggage') return 'doing_car';
    if (s?.kind === 'spill') return 'doing_pickup';
    if (s?.kind === 'lost' && person.activity === 'lost') return 'doing_lost';
    if (person.leader !== null) return 'doing_social';
    return person.errand?.why ?? 'doing_rest';
  }

  /** The goal of someone lost, as a phrase: a shop's sign, a district's name. */
  goalPhrase(id: number): Phrase | null {
    const s = this.people[id].situation;
    if (s?.kind !== 'lost') return null;
    const goal = s.goal;
    if (goal.word) return this.signPhrase(goal.word);
    if (goal.district !== undefined) {
      const name = this.districts[goal.district]?.name ?? '';
      return { say: name, meaning: name };
    }
    return { say: '', meaning: 'somewhere' };
  }

  // --- What the player does. ----------------------------------------------

  /** The one nearest (x, z), within `within` m, who is out. */
  nearest(x: number, z: number, within: number): number | null {
    let best: number | null = null;
    let bestD = within;
    this.people.forEach((p, i) => {
      if (p.activity === 'inside' || p.activity === 'gone') return;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /** Stopped to talk, turned to the player, for `seconds`; 0 lets them go. Whoever walks with them waits too. */
  hold(id: number, seconds: number): void {
    const person = this.people[id];
    const until = seconds > 0 ? this.time + seconds : 0;
    for (const p of [person, ...(person.leader !== null ? [this.people[person.leader]] : []), ...(person.follower !== null ? [this.people[person.follower]] : [])]) p.heldUntil = until;
  }

  /** The player offers to help with what they are dealing with: what they say to it. A suitcase to carry is the scene's to give the player. */
  offerHelp(id: number, fondness: number, decided?: boolean): { yes: boolean; why: 'wary' | 'proud' | 'hurry' } {
    const person = this.people[id];
    const s = person.situation;
    if (!s) return { yes: false, why: 'proud' };
    const what = s.kind === 'luggage' ? 'carry' : s.kind === 'spill' ? 'spill' : 'guide';
    const need = s.kind === 'lost' ? 0.6 : s.kind === 'luggage' ? 0.35 : 0.2;
    // `decided`: the language model, in their character, has already said yes or no.
    const odds = willAccept(person.persona, what, { asked: s.asked, need, fondness });
    const answer = decided === undefined ? odds : { yes: decided, why: odds.why };
    s.asked++;
    if (s.kind === 'luggage') s.help = answer.yes ? 'carrying' : 'declined';
    else if (s.kind === 'spill') s.declined = !answer.yes;
    else if (answer.yes) {
      s.guided = true;
      s.declined = false;
      person.following = 'player';
      person.activity = 'walk';
      this.hold(id, 0);
    } else s.declined = true;
    return answer;
  }

  /** A drink for them: yes if they are thirsty enough, or kind enough to take it. */
  offerDrink(id: number, fondness: number): boolean {
    const person = this.people[id];
    const { yes } = willAccept(person.persona, 'drink', { asked: 0, need: person.needs.thirst, fondness });
    if (yes || person.needs.thirst > 0.55) {
      person.needs.thirst = 0;
      if (person.errand?.satisfies === 'thirst') person.errand = null;
      return true;
    }
    return false;
  }

  /** Told or asked to go somewhere else (the language model's "go"). */
  sendTo(id: number, kind: PlaceKind): boolean {
    const person = this.people[id];
    const place = kind === 'door' ? person.home : this.nearestOf(kind, person, 3);
    if (!place) return false;
    const pose: Errand['pose'] = place.kind === 'bench' ? 'sit' : ['cafe', 'food', 'door', 'shop'].includes(place.kind) ? 'inside' : 'stand';
    this.go(person, { place, why: kind === 'door' ? 'doing_home' : kind === 'bench' || kind === 'park' ? 'doing_rest' : kind === 'vending' || kind === 'cafe' ? 'doing_thirst' : kind === 'food' ? 'doing_hunger' : 'doing_shop', pose, stay: 20 + this.next() * 30, satisfies: null });
    if (person.situation?.kind !== 'luggage') person.situation = null;
    return true;
  }

  /** Walks with the player a while (the language model's "follow"). */
  follow(id: number): void {
    this.people[id].following = 'player';
    this.hold(id, 0);
  }

  /** Stops following the player and gets on with their day. */
  unfollow(id: number): void {
    const person = this.people[id];
    person.following = null;
    if (person.errand) this.go(person, person.errand);
    else this.plan(person);
  }

  /** A dropped thing near (x, z) the player could pick up: whose, and which. */
  itemNear(x: number, z: number, within = 1.4): { id: number; index: number; item: number } | null {
    for (let id = 0; id < this.people.length; id++) {
      const s = this.people[id].situation;
      if (s?.kind !== 'spill' || s.declined) continue;
      const index = s.items.findIndex((it) => Math.hypot(it.x - x, it.z - z) < within);
      if (index >= 0) return { id, index, item: s.items[index].item };
    }
    return null;
  }

  pickUp(id: number, index: number): void {
    const s = this.people[id].situation;
    if (s?.kind !== 'spill' || !s.items[index]) return;
    s.items.splice(index, 1);
    s.byPlayer++;
    this.hold(id, 0);
  }

  /** Carrying someone's suitcase and at their car: where it goes. */
  carNear(player: PlayerState, within = 3.2): number | null {
    if (!player.carrying) return null;
    const s = this.people[player.carrying.id].situation;
    if (s?.kind !== 'luggage') return null;
    return Math.hypot(s.car.x - player.x, s.car.z - player.z) < within ? player.carrying.id : null;
  }

  /** The suitcase is in the car. */
  deliver(player: PlayerState): void {
    if (!player.carrying) return;
    const s = this.people[player.carrying.id].situation;
    if (s?.kind === 'luggage') s.help = 'delivered';
    player.carrying = null;
  }

  // --- Every frame. ---------------------------------------------------------

  step(ctx: StepContext): void {
    this.time = ctx.time;
    const { dt } = ctx;
    for (let id = 0; id < this.people.length; id++) {
      const person = this.people[id];
      for (const need of NEEDS) person.needs[need] = Math.min(1, person.needs[need] + ((GROWTH[person.persona.kind]?.[need] ?? 0.03) / 60) * dt);
      if (person.leader !== null) this.stepFollower(person, ctx);
      else this.stepPerson(id, person, ctx);
    }
    for (const car of this.cars.values()) {
      if (car.leaving !== null) car.leaving += dt;
      if (car.away && ctx.time > car.back) {
        car.away = false;
        car.leaving = null;
      }
    }
  }

  private stepFollower(person: Person, ctx: StepContext) {
    const leader = this.people[person.leader!];
    if (leader.activity === 'inside' || leader.activity === 'gone') {
      person.activity = leader.activity;
      return;
    }
    if (person.activity === 'inside' || person.activity === 'gone') this.keepBeside(person, 1);
    if (ctx.time < person.heldUntil) {
      person.activity = 'talk';
      person.speed = 0;
      person.turn += turnTo(person.turn, Math.atan2(ctx.player.x - person.x, ctx.player.z - person.z)) * Math.min(1, ctx.dt * 6);
      return;
    }
    this.keepBeside(person, ctx.dt);
    person.activity = leader.activity === 'sit' ? 'stand' : leader.activity;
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
    // Walking, the way they go; standing, turned to each other.
    const facing = leader.speed > 0.2 ? leader.turn : Math.atan2(leader.x - person.x, leader.z - person.z);
    person.turn += turnTo(person.turn, facing) * k;
  }

  private stepPerson(id: number, person: Person, ctx: StepContext) {
    const { time, dt, player } = ctx;
    const near = dist(person, player) < EARSHOT;
    if (person.activity === 'inside' || person.activity === 'gone') {
      if (time >= person.until) this.comeOut(person, ctx);
      return;
    }
    // Talking to the player: stopped, turned to them.
    if (time < person.heldUntil) {
      person.activity = 'talk';
      person.speed = 0;
      person.turn += turnTo(person.turn, Math.atan2(player.x - person.x, player.z - person.z)) * Math.min(1, dt * HOLD_FACE * 3);
      return;
    }
    if (person.activity === 'talk') person.activity = person.route.length ? 'walk' : 'stand';
    const s = person.situation;

    if (person.following === 'player') {
      this.stepFollowing(id, person, ctx);
      this.chatter(person, near, time);
      return;
    }

    // What they are dealing with.
    if (s?.kind === 'spill') {
      person.activity = 'crouch';
      person.speed = 0;
      if (time > s.nextPick && s.items.length) {
        s.items.shift();
        s.nextPick = time + 2.5 + this.next() * 2 + (person.persona.age > 65 ? 2 : 0);
      }
      if (!s.items.length) {
        if (s.byPlayer > 0) {
          if (near) this.say(person, 'thanks', Math.floor(this.next() * 2), 'reply');
          this.events.push({ kind: 'helped', id, what: 'spill' });
        }
        person.situation = null;
        person.activity = person.route.length ? 'walk' : 'stand';
      }
      return;
    }
    if (s?.kind === 'lost' && person.activity === 'lost') {
      person.speed = 0;
      // Looking about.
      person.turn += Math.sin(time * 0.7 + person.persona.seed * 10) * dt * 0.8;
      if (near && time > person.nextLine) {
        this.say(person, 'lost', Math.floor(this.next() * count('lost')), 'mutter');
        person.nextLine = time + 8 + this.next() * 8;
      }
      if (time > s.giveUpAt) {
        // Found it on their phone: on their way.
        person.situation = null;
        if (person.errand) this.go(person, person.errand);
      }
      return;
    }

    if (s?.kind === 'luggage' && person.leg >= person.route.length) {
      // At the car: waiting for their suitcase, loading it, off.
      this.atCar(id, person, s, ctx);
    } else if (person.activity === 'walk' || person.activity === 'waitLight' || person.activity === 'rest') {
      this.walk(id, person, ctx);
    } else if (time >= person.until) {
      // Done there.
      if (person.errand?.satisfies) person.needs[person.errand.satisfies] = 0;
      if (person.errand?.why === 'doing_bus') {
        // The bus came: away for a while, back at another stop.
        person.activity = 'gone';
        person.until = time + 40 + this.next() * 80;
        return;
      }
      this.plan(person, ctx.night);
      if (this.pendingSpill.delete(id)) this.spill(person, ctx);
    }
    this.chatter(person, near, time);
    // A nod for the player passing close, from the friendly ones.
    if (person.activity === 'walk' && person.persona.traits.warmth > 0.65 && time - person.noddedAt > 90 && dist(person, player) < 2.2 && Math.cos(turnTo(person.turn, Math.atan2(player.x - person.x, player.z - person.z))) > 0.5) {
      person.noddedAt = time;
      if (this.next() < 0.5) this.say(person, 'nod', Math.floor(this.next() * 2), 'nod');
    }
  }

  /** Phone calls and conversations, while they go about. */
  private chatter(person: Person, near: boolean, time: number) {
    if (time < person.nextLine) return;
    const { chatty } = person.persona.traits;
    const s = person.situation;
    if (s?.kind === 'luggage' && s.help !== 'carrying' && person.activity === 'rest') {
      if (near) this.say(person, 'heavy', Math.floor(this.next() * 2), 'mutter');
      person.nextLine = time + 6 + this.next() * 6;
      return;
    }
    if (person.follower !== null) {
      // Talking with the one beside them, a line and its answer in turn.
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
    // A call comes (or they make one).
    const phones = ['office', 'student', 'friend', 'shopper', 'courier', 'traveller', 'tourist', 'parent'].includes(person.persona.kind);
    if (phones && this.next() < 0.25 + chatty * 0.4 && person.activity !== 'sit') {
      person.phoneUntil = time + 18 + this.next() * 30;
      if (near) this.say(person, 'phone', 0, 'phone');
      person.nextLine = time + 3 + this.next() * 3;
      return;
    }
    person.nextLine = time + 20 + this.next() * 40;
  }

  private walk(id: number, person: Person, ctx: StepContext) {
    const { time, dt, player } = ctx;
    const s = person.situation;
    const wp = person.route[person.leg];
    if (!wp) return this.arrive(id, person, ctx);
    // Luggage: slow, and a rest now and then.
    let pace = KIND_SPEED[person.persona.kind] * person.pace;
    if (s?.kind === 'luggage') {
      pace = s.help === 'carrying' || s.help === 'delivered' ? 1.05 : 0.55;
      if (person.activity === 'rest') {
        person.speed = 0;
        if (time > s.nextRest) {
          person.activity = 'walk';
          s.nextRest = time + 7 + this.next() * 8;
        }
        return;
      }
      if (s.help !== 'carrying' && s.help !== 'delivered' && time > s.nextRest) {
        person.activity = 'rest';
        s.nextRest = time + 2.5 + this.next() * 2;
        return;
      }
    }
    // A road to cross: wait for the cars on it to have their red.
    if (wp.cross && !person.crossing) {
      if (!this.mayCross(wp.cross, time)) {
        person.activity = 'waitLight';
        person.speed = 0;
        person.turn += turnTo(person.turn, Math.atan2(wp.x - person.x, wp.z - person.z)) * Math.min(1, dt * 5);
        return;
      }
      person.crossing = true;
    }
    person.activity = 'walk';
    const dx = wp.x - person.x;
    const dz = wp.z - person.z;
    const d = Math.hypot(dx, dz);
    // Someone right in front (the player): slow and step round them.
    const toPlayer = { x: player.x - person.x, z: player.z - person.z };
    const ahead = d > 0 ? (toPlayer.x * dx + toPlayer.z * dz) / d : 0;
    const across = d > 0 ? (toPlayer.x * dz - toPlayer.z * dx) / d : 0;
    let sidestep = 0;
    if (ahead > 0 && ahead < 2.2 && Math.abs(across) < 0.9) {
      pace *= 0.45;
      sidestep = across > 0 ? -1 : 1;
    }
    const step = Math.min(d, pace * dt);
    if (d > 1e-4) {
      const ux = dx / d;
      const uz = dz / d;
      // Sideways: their right is (-uz, ux)... to the right of the way they go.
      person.x += ux * step + -uz * sidestep * dt * 1.2;
      person.z += uz * step + ux * sidestep * dt * 1.2;
      person.turn += turnTo(person.turn, Math.atan2(ux, uz)) * Math.min(1, dt * 8);
    }
    person.speed = dt > 0 ? step / dt : 0;
    if (d - step < 0.05) {
      person.leg++;
      person.crossing = false;
      // Lost partway, unless helped already.
      if (s?.kind === 'lost' && !s.guided && person.leg >= person.route.length) {
        person.activity = 'lost';
        s.giveUpAt = time + 45 + this.next() * 35;
        // The rest of the way, for when they find it.
        if (person.errand) {
          const from = this.streets.nearest(person.x, person.z);
          person.route = [...this.streets.route(from, person.errand.place.at), { x: person.errand.place.x, z: person.errand.place.z }];
          person.leg = 0;
        }
        return;
      }
    }
  }

  private mayCross(axis: Axis, time: number): boolean {
    const green = greenFor(time);
    return green !== axis;
  }

  /** There: start what they came for. */
  private arrive(id: number, person: Person, ctx: StepContext) {
    const { time } = ctx;
    const errand = person.errand;
    person.speed = 0;
    person.crossing = false;
    const s = person.situation;
    if (s?.kind === 'luggage') return this.atCar(id, person, s, ctx);
    if (!errand) {
      person.activity = 'stand';
      person.until = time + 3;
      return;
    }
    person.turn = errand.place.face;
    person.until = time + errand.stay;
    switch (errand.pose) {
      case 'inside':
        this.goInside(person, errand.stay);
        break;
      case 'sit':
        person.activity = 'sit';
        break;
      case 'browse':
        person.activity = 'browse';
        break;
      case 'waitBus':
        person.activity = 'waitBus';
        break;
      case 'sweep':
        person.activity = 'sweep';
        break;
      default:
        person.activity = 'stand';
    }
    // A shopper on the way out with a full bag may drop it.
    if (person.persona.kind === 'shopper' && errand.why === 'doing_shop' && this.next() < 0.3) this.pendingSpill.add(id);
  }

  private readonly pendingSpill = new Set<number>();

  private atCar(id: number, person: Person, s: Extract<Situation, { kind: 'luggage' }>, ctx: StepContext) {
    const { time, player } = ctx;
    const car = this.cars.get(s.car.id);
    person.turn = s.car.face + Math.PI;
    // The player has their other suitcase: wait for it.
    if (s.help === 'carrying') {
      person.activity = 'stand';
      s.waitingSince ??= time;
      if (time - s.waitingSince > 120 && dist(player, s.car) > 25) {
        this.events.push({ kind: 'gaveUp', id });
        if (player.carrying?.id === id) player.carrying = null;
        s.help = 'declined';
      }
      return;
    }
    if (person.activity !== 'load') {
      person.activity = 'load';
      person.until = time + 4;
      if (s.help === 'delivered') {
        if (dist(player, person) < EARSHOT) this.say(person, 'thanks', Math.floor(this.next() * 2), 'reply');
        this.events.push({ kind: 'helped', id, what: 'luggage' });
      }
      return;
    }
    if (time < person.until) return;
    // In, and away.
    if (car) {
      car.away = true;
      car.leaving = 0;
      car.back = time + 90 + this.next() * 120;
    }
    person.situation = null;
    person.activity = 'gone';
    person.until = (car?.back ?? time + 90) - 5;
    person.x = s.car.x;
    person.z = s.car.z;
  }

  private stepFollowing(id: number, person: Person, ctx: StepContext) {
    const { dt, player } = ctx;
    const s = person.situation;
    const d = dist(person, player);
    if (d > 45) {
      // Left behind: they'll find their own way.
      person.following = null;
      if (s?.kind === 'lost') {
        if (d < EARSHOT + 20) this.say(person, 'lostGiveUp', 0, 'reply');
        s.guided = false;
        person.situation = null;
      }
      if (person.errand) this.go(person, person.errand);
      return;
    }
    if (s?.kind === 'lost' && dist(person, s.goal) < 12) {
      person.following = null;
      person.situation = null;
      this.say(person, 'lostThanks', 0, 'reply');
      this.events.push({ kind: 'arrived', id });
      this.events.push({ kind: 'helped', id, what: 'lost' });
      if (person.errand) this.go(person, person.errand);
      return;
    }
    // A little behind the player, at their pace.
    const wantX = player.x - Math.sin(player.facing) * 1.6;
    const wantZ = player.z - Math.cos(player.facing) * 1.6;
    const gap = Math.hypot(wantX - person.x, wantZ - person.z);
    if (gap > 0.4) {
      const pace = Math.min(6, gap * 1.6 + 0.5);
      const step = Math.min(gap, pace * dt);
      const dx = ((wantX - person.x) / gap) * step;
      const dz = ((wantZ - person.z) / gap) * step;
      const to = ctx.solids ? ctx.solids.move(person.x, person.z, dx, dz, 0.3) : { x: person.x + dx, z: person.z + dz };
      person.speed = dt > 0 ? Math.hypot(to.x - person.x, to.z - person.z) / dt : 0;
      person.x = to.x;
      person.z = to.z;
      person.turn += turnTo(person.turn, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
      person.activity = 'walk';
    } else {
      person.speed = 0;
      person.activity = 'stand';
      person.turn += turnTo(person.turn, Math.atan2(player.x - person.x, player.z - person.z)) * Math.min(1, dt * 4);
    }
  }

  /** Out of a building (or back from a trip): on with their day. */
  private comeOut(person: Person, ctx: StepContext) {
    const id = this.people.indexOf(person);
    const at = person.activity === 'gone' ? (this.nearestOf('stop', person, 6) ?? person.home) : (person.errand?.place ?? person.home);
    if (person.errand?.satisfies) person.needs[person.errand.satisfies] = 0;
    this.place(person, at.x, at.z);
    person.turn = at.face + Math.PI;
    person.activity = 'stand';
    person.phoneUntil = 0;
    this.plan(person, ctx.night);
    if (person.follower !== null) this.keepBeside(this.people[person.follower], 1);
    // Shopping dropped just outside.
    if (this.pendingSpill.delete(id)) this.spill(person, ctx);
  }

  private spill(person: Person, ctx: StepContext) {
    const items = Array.from({ length: 3 + Math.floor(this.next() * 3) }, () => {
      const a = this.next() * Math.PI * 2;
      const r = 0.5 + this.next() * 1.2;
      return { x: person.x + Math.sin(a) * r, z: person.z + Math.cos(a) * r, item: Math.floor(this.next() * count('items')) };
    });
    person.situation = { kind: 'spill', items, byPlayer: 0, asked: 0, declined: false, nextPick: ctx.time + 2 };
    if (dist(person, ctx.player) < EARSHOT) this.say(person, 'spill', Math.floor(this.next() * 2), 'mutter');
  }

  /** For tests and the lab: drop someone's shopping now. */
  spillNow(id: number, ctx: Pick<StepContext, 'time' | 'player'>): void {
    this.spill(this.people[id], { ...ctx, dt: 0, night: 0, solids: null });
  }

  /** For tests and the lab: make someone lost now, on their way to `goal`. */
  loseNow(id: number, goal: Place, time: number): void {
    const person = this.people[id];
    person.errand = { place: goal, why: 'doing_sightsee', pose: 'stand', stay: 10, satisfies: 'duty' };
    person.situation = { kind: 'lost', goal, asked: 0, declined: false, guided: false, giveUpAt: time + 70 };
    person.activity = 'lost';
    person.route = [];
    person.leg = 0;
  }

  /** For tests and the lab: someone sets off with their luggage for a car now. */
  luggageNow(id: number, car: Place, time: number): void {
    const person = this.people[id];
    this.go(person, { place: car, why: 'doing_car', pose: 'stand', stay: 0, satisfies: 'duty' });
    person.situation = { kind: 'luggage', car, help: 'none', asked: 0, nextRest: time + 6, waitingSince: null };
  }

  /** Everyone the cars must not hit: those on the road. */
  onRoad(out: { x: number; z: number }[]): void {
    for (const p of this.people) if (p.crossing) out.push(p);
  }
}
