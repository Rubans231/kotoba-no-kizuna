import type { Group } from './lines';
import type { Persona } from './persona';

/**
 * How someone takes what they see happen: a thing taken from them, rubbish
 * dropped, a bump, something thrown, a wave, a knock at their door... Each
 * reaction comes from who they are (warm or curt, trusting or wary, proud,
 * tidy, a child), what it was to them (theirs, done to them, or just seen)
 * and what they already think of whoever did it. Nothing is scripted per
 * situation: the same rules meet whatever the player (or anyone) does. Pure.
 */

export type HappeningKind =
  | 'took'
  | 'returned'
  | 'gave'
  | 'littered'
  | 'binned'
  | 'cleaned'
  | 'bumped'
  | 'hit'
  | 'kicked'
  | 'threw'
  | 'inRoad'
  | 'jumpedOn'
  | 'waved'
  | 'knocked'
  | 'petted'
  | 'followed'
  | 'wished'
  | 'punched'
  | 'pickpocketed';

/** What it was to the one who saw it. */
export type Role = 'owner' | 'victim' | 'witness';

export interface Reaction {
  /** What they say, if anything. */
  say?: { group: Group; index: number };
  /** How their opinion of whoever did it changes (-3 to 3 scale). */
  fondness: number;
  /** What they do about it. */
  act?: 'approachBack' | 'approachScold' | 'approachChat' | 'watch' | 'avoid' | 'flee' | 'arrest' | 'waveBack' | 'fetchToBin' | 'none';
}

interface Context {
  /** What they think of whoever did it, -3 to 3 (or the player's reputation for a stranger). */
  opinion: number;
  /** Done by the player (people don't tell off strangers' children, say). */
  byPlayer: boolean;
  /** Done to them over and over lately. */
  again: number;
  /** 0 to 1, for the choices that must not always be the same. */
  chance: number;
}

const NOTHING: Reaction = { fondness: 0 };

/** Their reaction. Pure. */
export function react(persona: Persona, what: HappeningKind, role: Role, ctx: Context): Reaction {
  const { warmth, trust, pride, tidy, chatty } = persona.traits;
  const child = persona.kind === 'child';
  const fond = ctx.opinion;
  const pick = (n: number) => Math.floor(ctx.chance * n);
  switch (what) {
    case 'took':
      if (role === 'owner') return { say: { group: 'mine', index: warmth > 0.5 ? 1 : 0 }, fondness: -0.5, act: 'approachBack' };
      // Seeing a stranger pick up what isn't theirs: the careful ones keep an eye on them.
      return ctx.chance < (1 - trust) * 0.6 ? { fondness: -0.3, act: 'watch' } : { fondness: -0.1 };
    case 'returned':
      if (role === 'owner') return { say: { group: 'gotBack', index: 0 }, fondness: 2 };
      return { fondness: 0.3, ...(warmth > 0.7 && ctx.chance < 0.4 ? { say: { group: 'praise' as Group, index: 1 } } : {}) };
    case 'gave':
      return role === 'witness' ? { fondness: 0.2 } : NOTHING;
    case 'littered': {
      if (role !== 'witness') return NOTHING;
      const annoyed = tidy * 0.8 + pride * 0.2 - (child ? 0.4 : 0);
      if (annoyed < 0.45) return { fondness: -0.1 };
      if (persona.kind === 'cleaner') return { say: { group: 'litter', index: 1 }, fondness: -0.3, act: 'fetchToBin' };
      // The boldest tell them off to their face; others tut.
      if (annoyed > 0.7 && trust > 0.4 && ctx.byPlayer && ctx.chance < 0.5) return { say: { group: 'litter', index: 0 }, fondness: -0.4, act: 'approachScold' };
      return { say: ctx.chance < 0.5 ? { group: 'litter', index: 1 } : undefined, fondness: -0.3 };
    }
    case 'binned':
      return NOTHING;
    case 'cleaned':
      return role === 'witness' && (warmth > 0.5 || tidy > 0.7) ? { say: ctx.chance < 0.6 ? { group: 'praise', index: 0 } : undefined, fondness: 0.5 } : { fondness: 0.2 };
    case 'bumped':
      if (role === 'victim') {
        if (fond > 1.5 || (warmth > 0.75 && ctx.again === 0)) return { say: { group: 'forgive', index: 0 }, fondness: -0.3 };
        return { say: { group: 'bump', index: warmth > 0.5 ? 1 : 0 }, fondness: -1 - ctx.again * 0.5, act: ctx.again > 1 ? 'avoid' : 'none' };
      }
      return { fondness: -0.1, act: ctx.chance < 0.3 ? 'watch' : 'none' };
    case 'hit':
      if (role === 'victim') return { say: { group: 'hit', index: 0 }, fondness: -2, act: trust > 0.45 && pride > 0.3 && !child ? 'approachScold' : 'avoid' };
      return { fondness: -0.4, act: 1 - trust > 0.5 ? 'avoid' : 'watch' };
    case 'kicked':
      if (child) return ctx.chance < 0.5 ? { say: { group: 'wow', index: 0 }, fondness: 0.2 } : NOTHING;
      return tidy + pride > 1.1 && ctx.chance < 0.6 ? { say: { group: 'kicked', index: 0 }, fondness: -0.3 } : { fondness: -0.1 };
    case 'threw':
      return role === 'witness' ? { fondness: 0, act: ctx.chance < 0.2 ? 'watch' : 'none' } : NOTHING;
    case 'inRoad':
      return warmth > 0.45 && ctx.chance < 0.5 ? { say: { group: 'danger', index: pick(2) }, fondness: 0, act: 'watch' } : NOTHING;
    case 'jumpedOn':
      if (child) return { say: { group: 'wow', index: pick(2) }, fondness: 0.3 };
      return (pride > 0.6 || persona.age > 60) && ctx.chance < 0.5 ? { say: { group: 'bench', index: 0 }, fondness: -0.2 } : NOTHING;
    case 'waved':
      if (role !== 'witness') return NOTHING;
      // A wave back from the friendly; a look from the wary.
      if (fond >= 0 && (warmth > 0.4 || child || fond > 1)) return { say: { group: 'wave', index: pick(2) }, fondness: 0.2, act: chatty > 0.7 && ctx.chance < 0.3 ? 'approachChat' : 'waveBack' };
      return trust < 0.35 ? { fondness: -0.1, act: 'watch' } : NOTHING;
    case 'knocked':
      if (ctx.again > 1) return { say: { group: 'busy', index: 1 }, fondness: -1 };
      return { say: { group: 'door', index: 0 }, fondness: 0, act: 'approachChat' };
    case 'petted':
      if (role !== 'owner') return NOTHING;
      return trust + warmth + fond * 0.2 > 0.9 ? { say: { group: 'dogYes', index: 0 }, fondness: 0.6 } : { say: { group: 'dogNo', index: 0 }, fondness: -0.4, act: 'avoid' };
    case 'followed':
      if (role !== 'victim') return NOTHING;
      if (fond > 1) return { say: { group: 'again', index: 0 }, fondness: 0, act: 'approachChat' };
      return { say: { group: 'followed', index: 0 }, fondness: -0.6, act: trust < 0.5 ? 'avoid' : 'none' };
    case 'punched':
    case 'pickpocketed': {
      // The victim's part is the town's (fight back, flee, shout); here, whoever sees it.
      if (role !== 'witness') return NOTHING;
      if (persona.kind === 'officer') return { say: { group: 'policeStop', index: 0 }, fondness: -2, act: 'arrest' };
      const bold = pride > 0.6 && trust > 0.5 && !child && persona.age < 65;
      if (bold) return { say: { group: what === 'punched' ? 'stopIt' : 'thief', index: 0 }, fondness: -2, act: 'watch' };
      if (child || trust < 0.5) return { say: ctx.chance < 0.5 ? { group: 'help', index: 0 } : undefined, fondness: -1.5, act: 'flee' };
      return { say: ctx.chance < 0.4 ? { group: 'callPolice', index: 0 } : undefined, fondness: -1.5, act: 'avoid' };
    }
    case 'wished':
      return child || (chatty > 0.6 && ctx.chance < 0.3) ? { say: { group: 'wish', index: 0 }, fondness: 0.2 } : NOTHING;
  }
}

/** What someone who has never met the player thinks of them, from what the district says of them, -3 to 3. Pure. */
export function prior(persona: Persona, rep: { kind: number; mischief: number; known: number }): number {
  const { warmth, trust } = persona.traits;
  return Math.max(-3, Math.min(3, rep.kind * 2 * (0.5 + trust) - rep.mischief * 2.5 * (1.2 - trust * 0.5) + (warmth - 0.5) * 0.6 + rep.known * 0.3));
}
