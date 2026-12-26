import type { Phrase } from '../encounters';
import type { PlaceKind } from './places';
import { favouriteSpot, localReputation } from './tendencies';
import type { Reputation } from './tendencies';
import type { ThingKind } from './things';
import { KINDS } from './things';
import type { Goal, PlayerState, Request, Town } from './town';

/**
 * What happens next around the player, from what they tend to do. Nothing
 * is a fixed scene: someone nearby, as they are, is given a goal that fits
 * both them and the player's name in the district.
 *
 * - Known to help: someone struggling asks them for a hand; someone who
 *   doesn't know the city asks them the way.
 * - Known to give: someone asks for what they hold.
 * - Sociable: a talkative one comes up for a chat.
 * - Mischievous: the proud and tidy come to tell them off; the wary keep away.
 * - Lingering at a spot: a regular turns up there and recognises them.
 *
 * The language model can propose what happens too: `compilePlan` reads its
 * plan (a few steps in a small language) into goals, refusing whatever
 * doesn't fit the world. Pure, but for the town it reads.
 */

export interface Happens {
  id: number;
  goals: Goal[];
  /** In a few words, for the log and the tests. */
  why: string;
}

const MIN_GAP = 25;

/** Who is around the player and free: out, alone (not a pair), doing their day. */
function candidates(town: Town, player: PlayerState, from = 10, to = 40): number[] {
  return town.people
    .map((p, id) => ({ p, id, d: Math.hypot(p.x - player.x, p.z - player.z) }))
    .filter(({ p, d }) => d > from && d < to && p.pose !== 'hidden' && p.leader === null && p.follower === null && p.goals.length === 1 && p.goals[0].do === 'errand' && !p.request && p.heldUntil === 0)
    .map(({ id }) => id);
}

/** What happens next, if anything: call now and then (it keeps its own pace). */
export function direct(town: Town, player: PlayerState, time: number, last: number, chance: () => number): Happens | null {
  const rep = localReputation(town.tendencies, player.district);
  // The more the player does, the more happens around them; never too often.
  const lively = 0.25 + rep.kind + rep.social + rep.generous + rep.mischief * 0.8;
  if (time - last < MIN_GAP || chance() > Math.min(0.9, lively) * 0.5) return null;
  const options: { weight: number; make: () => Happens | null }[] = [
    { weight: 0.3 + rep.kind * 3, make: () => askCarry(town, player, time) },
    { weight: 0.3 + (rep.kind + rep.curious) * 2, make: () => askWay(town, player, time, chance) },
    { weight: rep.generous * 3 + (player.holding !== null ? 0.4 : 0), make: () => askThing(town, player, time, chance) },
    { weight: 0.2 + rep.social * 3, make: () => chat(town, player, time) },
    { weight: rep.mischief * 3, make: () => scold(town, player, time, rep) },
    { weight: 1.5, make: () => regular(town, player, time) },
  ];
  const total = options.reduce((s, o) => s + o.weight, 0);
  let r = chance() * total;
  for (const o of options) {
    r -= o.weight;
    if (r <= 0) return o.make();
  }
  return null;
}

const approach = (request: Request, time: number): Goal => ({ do: 'approach', who: 'player', request, until: time + 25 });

function askCarry(town: Town, player: PlayerState, time: number): Happens | null {
  if (player.holding !== null) return null;
  const id = candidates(town, player, 6, 35).find((i) => town.strain(i) > 0.8 && town.people[i].persona.traits.pride < 0.6);
  return id === undefined ? null : { id, goals: [approach({ kind: 'carry', thing: town.people[id].hands[0] }, time)], why: 'struggling, asks the helpful player for a hand' };
}

function askWay(town: Town, player: PlayerState, time: number, chance: () => number): Happens | null {
  const id = candidates(town, player).find((i) => town.people[i].persona.knowsCity < 0.6);
  if (id === undefined) return null;
  const squares = town.places.filter((p) => p.kind === 'square' || p.kind === 'shop' || p.kind === 'cafe');
  const place = squares[Math.floor(chance() * squares.length)];
  return place ? { id, goals: [approach({ kind: 'way', place }, time)], why: 'new to the city, asks the player the way' } : null;
}

function askThing(town: Town, player: PlayerState, time: number, chance: () => number): Happens | null {
  const held = player.holding !== null ? town.things.all[player.holding].kind : null;
  const want: ThingKind = held && (KINDS[held].gift ?? 0) > 0 ? held : (['can', 'food', 'coin'] as const)[Math.floor(chance() * 3)];
  const id = candidates(town, player).find((i) => {
    const p = town.people[i];
    return (want === 'can' ? p.needs.thirst > 0.4 : want === 'food' ? p.needs.hunger > 0.4 : p.persona.kind === 'child' || p.persona.traits.trust > 0.6) && p.persona.traits.pride < 0.5;
  });
  return id === undefined ? null : { id, goals: [approach({ kind: 'thing', want }, time)], why: `asks the generous player for ${want}` };
}

function chat(town: Town, player: PlayerState, time: number): Happens | null {
  const id = candidates(town, player, 5, 30).find((i) => town.people[i].persona.traits.chatty > 0.6 && town.opinion(i, player.district) >= 0);
  return id === undefined ? null : { id, goals: [approach({ kind: 'chat' }, time)], why: 'a chatty one comes over to talk' };
}

function scold(town: Town, player: PlayerState, time: number, rep: Reputation): Happens | null {
  if (rep.mischief < 0.2) return null;
  const bad = [...town.happenings].reverse().find((h) => h.actor === 'player' && (h.what === 'littered' || h.what === 'hit' || h.what === 'bumped' || h.what === 'kicked'));
  if (!bad) return null;
  const id = candidates(town, player, 4, 25).find((i) => {
    const t = town.people[i].persona.traits;
    return t.pride + t.tidy > 1.1 && t.trust > 0.4;
  });
  return id === undefined ? null : { id, goals: [approach({ kind: 'scold', why: bad.what }, time)], why: 'someone comes to tell the player off' };
}

function regular(town: Town, player: PlayerState, time: number): Happens | null {
  const spot = favouriteSpot(town.tendencies);
  if (spot === null) return null;
  const place = town.things.all[spot];
  if (Math.hypot(place.x - player.x, place.z - player.z) > 20) return null;
  // The same one each time: who that spot's regular is.
  const all = candidates(town, player, 8, 80);
  if (!all.length) return null;
  const id = all.reduce((best, i) => ((i * 7919 + spot) % 101 < (best * 7919 + spot) % 101 ? i : best), all[0]);
  return { id, goals: [{ do: 'walkTo', x: place.x + 1.2, z: place.z + 1.2 }, approach({ kind: 'regular' }, time)], why: 'the regular of the player’s favourite spot turns up' };
}

// --- The language model's plans. ---------------------------------------------------

/** One step of a plan, as the model writes it. */
export interface PlanStep {
  do: 'approach' | 'goto' | 'wait' | 'follow' | 'drop' | 'give' | 'sit' | 'say';
  say?: string;
  reading?: string;
  meaning?: string;
  ask?: 'chat' | 'carry' | 'way' | 'thing';
  thing?: string;
  place?: string;
  seconds?: number;
}

export interface ModelPlan {
  /** The number of someone in the list the model was given. */
  person: number;
  steps: PlanStep[];
  why?: string;
}

const PLACES: Record<string, PlaceKind> = { cafe: 'cafe', food: 'food', shop: 'shop', vending: 'vending', bench: 'bench', park: 'park', stop: 'stop', home: 'door', square: 'square', kiosk: 'kiosk' };

/** The model's plan as goals for one of the town's people; null if it doesn't fit the world. Pure, but for reading the town. */
export function compilePlan(town: Town, plan: unknown, allowed: number[], time: number): Happens | null {
  if (!plan || typeof plan !== 'object') return null;
  const p = plan as ModelPlan;
  if (!Number.isInteger(p.person) || !allowed.includes(p.person) || !Array.isArray(p.steps) || !p.steps.length || p.steps.length > 5) return null;
  const id = p.person;
  const person = town.people[id];
  const goals: Goal[] = [];
  let spoken: Phrase | null = null;
  for (const raw of p.steps) {
    if (!raw || typeof raw !== 'object') return null;
    const step = raw as PlanStep;
    const phrase = typeof step.say === 'string' && step.say.trim() && step.say.length < 200 ? { say: step.say.trim(), reading: typeof step.reading === 'string' && step.reading !== step.say ? step.reading : undefined, meaning: typeof step.meaning === 'string' ? step.meaning : step.say } : null;
    switch (step.do) {
      case 'approach': {
        const ask = step.ask ?? 'chat';
        let request: Request;
        if (ask === 'thing') {
          const want = step.thing as ThingKind;
          if (!(want in KINDS) || !KINDS[want].portable) return null;
          request = { kind: 'thing', want };
        } else if (ask === 'carry') {
          if (!person.hands.length) return null;
          request = { kind: 'carry', thing: person.hands[0] };
        } else if (ask === 'way') {
          const kind = PLACES[step.place ?? 'square'];
          const place = town.places.find((pl) => pl.kind === kind);
          if (!place) return null;
          request = { kind: 'way', place };
        } else request = phrase ? { kind: 'say', phrase } : { kind: 'chat' };
        goals.push({ do: 'approach', who: 'player', request, until: time + 30 });
        break;
      }
      case 'goto': {
        const kind = PLACES[step.place ?? ''];
        if (!kind) return null;
        const place = kind === 'door' ? person.home : town.places.filter((pl) => pl.kind === kind).sort((a, b) => Math.hypot(a.x - person.x, a.z - person.z) - Math.hypot(b.x - person.x, b.z - person.z))[0];
        if (!place) return null;
        goals.push({ do: 'walkTo', x: place.x, z: place.z });
        break;
      }
      case 'wait':
        goals.push({ do: 'stay', pose: 'stand', until: time + Math.max(1, Math.min(60, Number(step.seconds) || 5)) });
        break;
      case 'sit': {
        const bench = town.things.near(person.x, person.z, 40, (t) => t.kind === 'bench')[0];
        if (!bench) return null;
        goals.push({ do: 'walkTo', x: bench.x, z: bench.z }, { do: 'stay', pose: 'sit', until: time + 30, face: bench.turn + Math.PI });
        break;
      }
      case 'follow':
        goals.push({ do: 'follow', who: 'player', until: time + Math.max(10, Math.min(180, Number(step.seconds) || 60)) });
        break;
      case 'say':
        if (!phrase) return null;
        spoken = phrase;
        break;
      case 'drop':
        if (!person.hands.length) return null;
        goals.push({ do: 'drop' });
        break;
      case 'give':
        if (!person.hands.length) return null;
        goals.push({ do: 'present', until: time + 30 });
        break;
      default:
        return null;
    }
  }
  if (spoken) goals.push({ do: 'approach', who: 'player', request: { kind: 'say', phrase: spoken }, until: time + 30 });
  return { id, goals, why: typeof p.why === 'string' ? p.why.slice(0, 120) : 'proposed by the language model' };
}

/** What the model is told of the scene, to propose a plan from. Pure, but for reading the town. */
export function sceneForModel(town: Town, player: PlayerState, languageName: string, recent: string[]): { text: string; allowed: number[] } {
  const near = candidates(town, player, 4, 40).slice(0, 8);
  const rep = localReputation(town.tendencies, player.district);
  const people = near.map((id) => {
    const p = town.people[id];
    const holds = p.hands.map((t) => town.things.all[t].kind).join(', ') || 'nothing';
    return `${id}: ${p.persona.name.latin}, ${p.persona.age}, ${p.persona.life}; ${p.persona.temper}; ${town.purpose(id).replace('doing_', '')}; holds ${holds}; thinks of the player ${town.opinion(id, player.district).toFixed(1)}`;
  });
  const holding = player.holding !== null ? town.things.all[player.holding].kind : 'nothing';
  const text = [
    `A city street in a language-learning game. The player is learning ${languageName}; what people say must be in ${languageName}, short and everyday.`,
    `The player holds ${holding}. Their reputation here (0 to 1): kind ${rep.kind.toFixed(2)}, mischief ${rep.mischief.toFixed(2)}, sociable ${rep.social.toFixed(2)}, generous ${rep.generous.toFixed(2)}, curious ${rep.curious.toFixed(2)}, known here ${rep.known.toFixed(2)}.`,
    recent.length ? `Lately the player: ${recent.join('; ')}.` : '',
    'People nearby (number: who, doing what):',
    ...people,
    'Propose ONE small, believable thing that happens next with one of them, that fits who they are and what the player tends to do. It need not involve the player, but may.',
    'Reply with JSON only: {"person": number, "why": "a few English words", "steps": [ ... up to 4 steps ... ]}',
    'Steps: {"do":"approach","ask":"chat|carry|way|thing","thing":"can|food|coin|newspaper|flowers|ball","place":"cafe|shop|square|park|stop|kiosk","say":"their words","reading":"reading (kana/pinyin) or empty","meaning":"English"} (they come up to the player), {"do":"goto","place":"cafe|food|shop|vending|bench|park|stop|home|square|kiosk"}, {"do":"wait","seconds":n}, {"do":"sit"}, {"do":"follow","seconds":n}, {"do":"say","say":"...","reading":"...","meaning":"..."}, {"do":"drop"} (drops what they hold), {"do":"give"} (gives the player what they hold).',
  ]
    .filter(Boolean)
    .join('\n');
  return { text, allowed: near };
}
