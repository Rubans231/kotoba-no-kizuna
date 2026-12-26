import type { Phrase } from '../encounters';
import { KINDS, thingName } from './things';
import type { Thing, ThingKind } from './things';
import type { PlayerState, Town } from './town';
import { describe } from './persona';

/**
 * What the player can do with whatever is before them: the person or the
 * thing they face, nearest first, and what can be done with it, the most
 * likely first (E). Anything in the street has something: a bench is sat
 * on, a machine buys from (or kicked), a bin takes rubbish (or is kicked
 * over), a door is knocked at, a stop waited at, a fountain wished at, a
 * ball kicked, a bag picked up. Pure, but for reading the town.
 */

export type Verb = 'talk' | 'give' | 'carry' | 'pet' | 'pickpocket' | 'pickUp' | 'kick' | 'bin' | 'buy' | 'sit' | 'read' | 'knock' | 'waitBus' | 'wish' | 'shake' | 'look';

export type Target = { kind: 'person'; id: number } | { kind: 'thing'; id: number };

export interface Option {
  verb: Verb;
  target: Target;
  /** What it says, in English with the thing's name in the language. */
  label: string;
}

/** How near each is to be used, m. */
const RANGE: Partial<Record<ThingKind, number>> = {
  bench: 1.7, vending: 2.2, kiosk: 3, bin: 1.8, sign: 8, door: 2.2, shelter: 3, fountain: 6.5, tree: 1.9, lamp: 1.4, light: 1.4, car: 3,
};

const VERB_WORD: Record<Verb, string> = {
  talk: 'Talk to', give: 'Give', carry: 'Offer to carry for', pet: 'Pet the dog of', pickpocket: 'Pick the pocket of', pickUp: 'Pick up', kick: 'Kick', bin: 'Throw away in', buy: 'Buy from', sit: 'Sit on',
  read: 'Read', knock: 'Knock at', waitBus: 'Wait for the bus at', wish: 'Toss a coin in', shake: 'Shake', look: 'Look at',
};

const named = (n: Phrase) => (n.meaning && n.meaning !== n.say ? `${n.say} (${n.meaning})` : n.say);

/** Options for what the player faces, the best first. `nameOf`: a person's name if known. Pure, but for the town. */
export function optionsAt(town: Town, player: PlayerState, language: string, nameOf: (id: number) => string | null): Option[] {
  const ahead = (x: number, z: number) => {
    const d = Math.hypot(x - player.x, z - player.z);
    return d < 0.8 ? 1 : ((x - player.x) * Math.sin(player.facing) + (z - player.z) * Math.cos(player.facing)) / d;
  };
  const holding = player.holding !== null ? town.things.all[player.holding] : null;
  const candidates: { target: Target; d: number }[] = [];
  const someone = town.nearest(player.x, player.z, 2.6);
  if (someone !== null) candidates.push({ target: { kind: 'person', id: someone }, d: Math.hypot(town.people[someone].x - player.x, town.people[someone].z - player.z) - 0.4 });
  for (const t of town.things.near(player.x, player.z, 9)) {
    if (t.heldBy !== null || t.inside !== null || t.gone) continue;
    const range = t.fixed ? (RANGE[t.kind] ?? 1.5) : 1.5;
    const d = Math.hypot(t.x - player.x, t.z - player.z);
    if (d > range) continue;
    // Signs and far things only when faced.
    if ((t.kind === 'sign' || d > 2) && ahead(t.x, t.z) < 0.4) continue;
    candidates.push({ target: { kind: 'thing', id: t.id }, d: t.kind === 'sign' ? d + 3 : t.fixed ? d + 0.3 : d });
  }
  candidates.sort((a, b) => a.d - b.d);
  const first = candidates[0];
  if (!first) return [];
  const out: Option[] = [];
  const add = (verb: Verb, target: Target, what: string) => out.push({ verb, target, label: `${VERB_WORD[verb]} ${what}` });
  if (first.target.kind === 'person') {
    const id = first.target.id;
    const p = town.people[id];
    const who = nameOf(id) ?? describe(p.persona);
    add('talk', first.target, who);
    if (holding) out.push({ verb: 'give', target: first.target, label: `${holding.owner === id ? 'Give back' : 'Give'} the ${named(thingName(holding.kind, language))} to ${who}` });
    if (!holding && town.strain(id) > 0.75 && p.hands.length) add('carry', first.target, who);
    if (p.persona.look.dog) add('pet', first.target, who);
    // From behind, unseen: their pocket.
    const behind = Math.cos(Math.atan2(Math.sin(Math.atan2(player.x - p.x, player.z - p.z) - p.turn), Math.cos(Math.atan2(player.x - p.x, player.z - p.z) - p.turn))) < -0.2;
    if (behind && p.pose !== 'down') add('pickpocket', first.target, who);
    return out;
  }
  const thing: Thing = town.things.all[first.target.id];
  const name = named(thingName(thing.kind, language));
  const t = first.target;
  if (!thing.fixed) {
    if (!holding) add('pickUp', t, `the ${name}`);
    add('kick', t, `the ${name}`);
    return out;
  }
  switch (thing.kind) {
    case 'bench':
      add('sit', t, `the ${name}`);
      break;
    case 'vending':
    case 'kiosk':
      add('buy', t, `the ${name}`);
      if (thing.kind === 'vending') add('kick', t, `the ${name}`);
      break;
    case 'bin':
      if (holding) add('bin', t, `the ${name}`);
      add('kick', t, `the ${name}`);
      break;
    case 'sign':
      out.push({ verb: 'read', target: t, label: `Read “${thing.word ?? ''}”` });
      break;
    case 'door':
      add('knock', t, `the ${name}`);
      break;
    case 'shelter':
      add('waitBus', t, `the ${name}`);
      break;
    case 'fountain':
      add('wish', t, `the ${name}`);
      break;
    case 'tree':
      add('shake', t, `the ${name}`);
      break;
    default:
      add('look', t, `the ${name}`);
      if (thing.kind === 'lamp') add('kick', t, `the ${name}`);
  }
  return out;
}

/** What the player can do with what they hold, with its key. Pure. */
export function heldOptions(kind: ThingKind | null): { key: string; label: string; verb: 'use' | 'drop' | 'throw' }[] {
  if (!kind) return [];
  const use = kind === 'can' ? 'Drink it' : kind === 'food' ? 'Eat it' : kind === 'newspaper' ? 'Read it' : kind === 'flowers' ? 'Smell them' : null;
  return [...(use ? [{ key: 'U', label: use, verb: 'use' as const }] : []), { key: 'Q', label: KINDS[kind].litter ? 'Drop it (litter)' : 'Put it down', verb: 'drop' }, { key: 'F', label: 'Throw it', verb: 'throw' }];
}
