import type { AbilityEffect } from '../data/abilities';
import type { CompanionPersona, TeachingArchetype } from '../core/types/companion';

/**
 * Talents: what each companion is good at, her own, grown over a long time.
 *
 * Every companion has three talents, each with five ranks:
 *   signature  how she teaches, in her own way: she does it now and then, then
 *              often, then always; at rank 4 the others pick it up now and
 *              then, and at rank 5 every companion does it (a switch on the
 *              Talents page)
 *   heart      how fast she grows close to you
 *   fortune    what she brings in: gems from the stories she tells, gems from
 *              the cards you study with her, or shards when she's sold
 *
 * Ranks are bought with her resonance, earned only by time spent with her:
 * her replies, the cards reviewed while she's your companion, her stories,
 * and copies of her. Each rank also needs a deeper bond, and the last two
 * gems. All of it is about a few months of daily study per companion.
 */

export type TalentKind = 'signature' | 'heart' | 'fortune';
export const TALENT_KINDS: TalentKind[] = ['signature', 'heart', 'fortune'];
export type Fortune = 'story' | 'study' | 'sell';
export const MAX_RANK = 5;

export interface Talent {
  kind: TalentKind;
  name: string;
  /** Who she is, in this talent. */
  description: string;
  /** Signature: what she does, said to the model. */
  teaching?: string;
  /** Signature of the shipped companions: a built-in effect every companion takes on at rank 5. */
  effect?: AbilityEffect;
  fortune?: Fortune;
}

/** Resonance for each rank, from the first. */
export const RANK_COST = [150, 400, 900, 1800, 3500] as const;
/** The bond (src/lib/relationship.ts overallBondLevel, 1 to 6) each rank needs. */
export const RANK_BOND = [1, 2, 3, 4, 5] as const;
/** Gems each rank costs too: the last two. */
export const RANK_GEMS = [0, 0, 0, 300, 800] as const;

/** What she earns resonance with. */
export const RESONANCE = {
  /** Each reply of hers in a chat. */
  reply: 3,
  /** Each card reviewed while she is your companion. */
  review: 1,
  /** A story she hosts, watched to the end; each right answer adds more. */
  storyHost: 20,
  storyGuest: 10,
  storyAnswer: 5,
  /** Each extra copy of her. */
  copy: 200,
  /** An ability unlocked under the old rules. */
  oldAbility: 1500,
} as const;

const SIGNATURE_WORDS: Record<number, string> = { 1: 'Now and then', 2: 'Often', 3: 'Always', 4: 'Always', 5: 'Always' };

/** What each rank of a talent does, in words. Pure. */
export function rankEffect(talent: Talent, rank: number): string {
  if (rank <= 0) return 'Not awakened.';
  switch (talent.kind) {
    case 'signature': {
      const what = talent.teaching ?? talent.description;
      if (rank === 5) return `Every companion, always: ${lower(what)}`;
      if (rank === 4) return `She always does; the others now and then: ${lower(what)}`;
      return `${SIGNATURE_WORDS[rank]}: ${lower(what)}`;
    }
    case 'heart':
      return `+${Math.round(bondBonus(rank) * 100)}% bond from everything you share with her${rank === 5 ? ', and every moment with her counts double toward her resonance' : ''}.`;
    case 'fortune':
      if (talent.fortune === 'story') return `The stories she hosts pay ${Math.round(storyBonus(rank) * 100)}% more gems.`;
      if (talent.fortune === 'study') return `1 gem for every ${studyEvery(rank)} cards you review while she's your companion.`;
      return `She sells for ${Math.round(sellBonus(rank) * 100)}% more shards.`;
  }
}

const lower = (text: string) => (text ? text[0].toLowerCase() + text.slice(1) : text);

export const bondBonus = (rank: number) => [0, 0.08, 0.16, 0.25, 0.35, 0.5][rank] ?? 0;
export const storyBonus = (rank: number) => [0, 0.15, 0.3, 0.5, 0.75, 1][rank] ?? 0;
export const sellBonus = (rank: number) => [0, 0.1, 0.2, 0.35, 0.5, 0.75][rank] ?? 0;
/** Cards per gem; no gems before rank 1. */
export const studyEvery = (rank: number) => [Infinity, 25, 20, 15, 10, 6][rank] ?? Infinity;

export interface TalentState {
  /** Resonance to spend, by character. */
  resonance: Record<string, number>;
  /** Earned in all, by character: what she's been given, for the sheet. */
  earned: Record<string, number>;
  /** Ranks awakened, by character and talent. */
  ranks: Record<string, Partial<Record<TalentKind, number>>>;
  /** Cards reviewed with her since the last gem of a study fortune. */
  studied: Record<string, number>;
}

export const DEFAULT_TALENTS: TalentState = { resonance: {}, earned: {}, ranks: {}, studied: {} };

export const rankOf = (state: TalentState, characterId: string, kind: TalentKind): number => state.ranks[characterId]?.[kind] ?? 0;

/** Whether the next rank of a talent can be awakened, and if not, what is missing. Pure. */
export function nextRank(state: TalentState, characterId: string, kind: TalentKind, bond: number, gems: number): { rank: number; cost: number; bond: number; gems: number; missing: string | null } | null {
  const rank = rankOf(state, characterId, kind);
  if (rank >= MAX_RANK) return null;
  const cost = RANK_COST[rank];
  const need = { rank: rank + 1, cost, bond: RANK_BOND[rank], gems: RANK_GEMS[rank] };
  const have = state.resonance[characterId] ?? 0;
  const missing =
    bond < need.bond ? `a bond of level ${need.bond} (now ${bond})` : have < cost ? `${cost - have} more resonance` : gems < need.gems ? `${need.gems - gems} more gems` : null;
  return { ...need, missing };
}

/** Adds resonance; with her heart at rank 5, twice as much. Pure. */
export function withResonance(state: TalentState, characterId: string, amount: number): TalentState {
  const gain = rankOf(state, characterId, 'heart') >= MAX_RANK ? amount * 2 : amount;
  return {
    ...state,
    resonance: { ...state.resonance, [characterId]: (state.resonance[characterId] ?? 0) + gain },
    earned: { ...state.earned, [characterId]: (state.earned[characterId] ?? 0) + gain },
  };
}

/** Awakens the next rank, paying its resonance. Pure; check nextRank first. */
export function awakened(state: TalentState, characterId: string, kind: TalentKind): TalentState {
  const rank = rankOf(state, characterId, kind);
  return {
    ...state,
    resonance: { ...state.resonance, [characterId]: (state.resonance[characterId] ?? 0) - RANK_COST[rank] },
    ranks: { ...state.ranks, [characterId]: { ...state.ranks[characterId], [kind]: rank + 1 } },
  };
}

// ---------------------------------------------------------------------------
// Whose talents are what
// ---------------------------------------------------------------------------

/** The shipped companions' talents, written by hand. */
const SHIPPED: Record<string, Talent[]> = {
  rin_slang: [
    { kind: 'signature', name: 'Register Radar', description: "Rin trained her ear on group chats and streams: she can't help pointing out when something sounds casual or formal.", teaching: "Say for each new word whether it's casual, neutral or formal, and where you'd hear it.", effect: 'register_radar' },
    { kind: 'heart', name: 'Ride or Die', description: 'Once Rin decides you are her little sibling, there is no going back.' },
    { kind: 'fortune', name: 'Clout', description: 'Her stories go viral. Somehow that pays.', fortune: 'story' },
  ],
  sora_news: [
    { kind: 'signature', name: 'Context Booster', description: 'Sora never explains a word without performing it in a sentence.', teaching: 'Give every new word a short real-world example sentence, as it would be said in the news or on the street.', effect: 'context_booster' },
    { kind: 'heart', name: 'On the Record', description: 'Sora remembers everything you tell her, and quotes it back.' },
    { kind: 'fortune', name: 'Scoop', description: 'Sora turns your study hours into a story worth paying for.', fortune: 'study' },
  ],
  aoi_grammar: [
    { kind: 'signature', name: 'Deep Teaching', description: "Aoi doesn't believe any word deserves a shallow explanation.", teaching: 'Teach every word at full depth: its nuance, a memory hook and related words.', effect: 'deep_teaching' },
    { kind: 'heart', name: 'Quiet Devotion', description: 'Aoi warms up slowly, and then completely.' },
    { kind: 'fortune', name: 'Diligence', description: 'Every card you finish with Aoi is a small coin in the jar.', fortune: 'study' },
  ],
  yui_kanji: [
    { kind: 'signature', name: "Detective's Case File", description: "Yui can't look at a kanji without cracking it open.", teaching: 'Break every kanji down into its parts (radicals and components) and what each one hints at.', effect: 'kanji_breakdown' },
    { kind: 'heart', name: 'Partner in Crime', description: 'Solve enough cases together and Yui trusts you with the hard ones.' },
    { kind: 'fortune', name: 'Finder’s Fee', description: 'Yui knows a buyer for everything. Even herself.', fortune: 'sell' },
  ],
};

/** Which fortune a kind of companion has, when she wasn't given one. Pure. */
export function fortuneFor(archetype: TeachingArchetype, characterId: string): Fortune {
  const byKind: Partial<Record<TeachingArchetype, Fortune>> = { idol: 'story', historian: 'story', professor: 'study', detective: 'sell', big_sister: 'study' };
  const all: Fortune[] = ['story', 'study', 'sell'];
  return byKind[archetype] ?? all[[...characterId].reduce((sum, c) => sum + c.charCodeAt(0), 0) % all.length];
}

/**
 * Her talents: the shipped companions' own, the ones written for her (her
 * specialty and personality, by the language model), or until then a
 * plain version of each. Pure.
 */
export function talentsOf(persona: Pick<CompanionPersona, 'characterId' | 'displayName' | 'specialty' | 'archetype'>, written: Talent[] | null): Talent[] {
  const shipped = SHIPPED[persona.characterId];
  if (shipped) return shipped;
  const fortune = fortuneFor(persona.archetype, persona.characterId);
  const plain: Record<TalentKind, Talent> = {
    signature: { kind: 'signature', name: `${persona.displayName}'s Way`, description: `How ${persona.displayName} teaches ${persona.specialty}.`, teaching: `Teach the way only you do: bring ${persona.specialty} into every explanation with one vivid example from it.` },
    heart: { kind: 'heart', name: 'Closer', description: `${persona.displayName} opens up to you, bit by bit.` },
    fortune: { kind: 'fortune', name: 'Good Luck Charm', description: `Time with ${persona.displayName} pays, in its way.`, fortune },
  };
  return TALENT_KINDS.map((kind) => {
    const own = written?.find((t) => t.kind === kind);
    // Her fortune is decided by who she is, whatever was written.
    return own ? { ...plain[kind], ...own, ...(kind === 'fortune' && { fortune }) } : plain[kind];
  });
}

/** What the language model is asked for her talents. Pure. */
export function talentPrompt(persona: Pick<CompanionPersona, 'displayName' | 'personality' | 'specialty' | 'teachingPhilosophy' | 'archetype' | 'characterId'>): string {
  const fortune = fortuneFor(persona.archetype, persona.characterId);
  const pays = { story: 'the stories she tells pay more', study: 'studying cards with her earns gems', sell: 'she is worth more if sold' }[fortune];
  return `${persona.displayName} is a companion in a learning app. Personality: ${persona.personality} Specialty: ${persona.specialty}. How she teaches: ${persona.teachingPhilosophy}

Invent her three talents, each unmistakably hers (a name of 1 to 4 words, and one playful sentence about her):
- "signature": a teaching habit only she has, which fits her. Also "teaching": the habit as an instruction to a teacher, one sentence, concrete (e.g. "End every explanation with a tiny rhyme to remember it by.").
- "heart": how she grows close to someone.
- "fortune": a talent by which ${pays}.

Reply with only JSON: {"signature": {"name": "...", "description": "...", "teaching": "..."}, "heart": {"name": "...", "description": "..."}, "fortune": {"name": "...", "description": "..."}}`;
}

/** Her talents as written by the model, cleaned; null if unusable. Pure. */
export function cleanTalents(draft: unknown): Talent[] | null {
  if (!draft || typeof draft !== 'object') return null;
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const talents = TALENT_KINDS.flatMap((kind): Talent[] => {
    const raw = (draft as Record<string, Record<string, unknown> | undefined>)[kind];
    const name = text(raw?.name, 40);
    const description = text(raw?.description, 220);
    if (!name || !description) return [];
    const teaching = kind === 'signature' ? text(raw?.teaching, 240) : '';
    if (kind === 'signature' && !teaching) return [];
    return [{ kind, name, description, ...(teaching && { teaching }) }];
  });
  return talents.length ? talents : null;
}

// ---------------------------------------------------------------------------
// What they do
// ---------------------------------------------------------------------------

export interface TalentEffects {
  /** Said to the model in her own prompt. */
  teaching: string[];
  bondXp: number;
  sellBonus: number;
  storyBonus: number;
  /** Cards per gem while she's your companion; Infinity: none. */
  studyEvery: number;
}

/** What her talents do for her; `everyone` is every owned companion's talents, for what they share. Pure. */
export function talentEffects(state: TalentState, characterId: string, talents: Talent[], everyone: { characterId: string; talents: Talent[] }[], enabledGlobal: string[]): TalentEffects & { globalEffects: AbilityEffect[] } {
  const rank = (kind: TalentKind) => rankOf(state, characterId, kind);
  const own = (kind: TalentKind) => talents.find((t) => t.kind === kind);
  const teaching: string[] = [];
  const signature = own('signature');
  const sig = rank('signature');
  if (signature?.teaching && sig > 0) teaching.push(`${SIGNATURE_WORDS[sig]}: ${lower(signature.teaching)}`);
  const globalEffects: AbilityEffect[] = [];
  // What the others share with her.
  for (const other of everyone) {
    if (other.characterId === characterId) continue;
    const theirs = other.talents.find((t) => t.kind === 'signature');
    const theirRank = rankOf(state, other.characterId, 'signature');
    if (!theirs?.teaching || theirRank < 4) continue;
    if (theirRank === 5 && !enabledGlobal.includes(globalTalentId(other.characterId))) continue;
    if (theirRank === 5 && theirs.effect) globalEffects.push(theirs.effect);
    else teaching.push(`${theirRank === 5 ? 'Always' : 'Now and then'} (learned from ${theirs.name}): ${lower(theirs.teaching)}`);
  }
  if (signature?.effect && sig >= 3) globalEffects.push(signature.effect);
  const fortune = own('fortune');
  const fortuneRank = rank('fortune');
  return {
    teaching,
    bondXp: bondBonus(rank('heart')),
    sellBonus: fortune?.fortune === 'sell' ? sellBonus(fortuneRank) : 0,
    storyBonus: fortune?.fortune === 'story' ? storyBonus(fortuneRank) : 0,
    studyEvery: fortune?.fortune === 'study' ? studyEvery(fortuneRank) : Infinity,
    globalEffects: [...new Set(globalEffects)],
  };
}

/** The switch for a signature every companion has taken on. */
export const globalTalentId = (characterId: string) => `talent:${characterId}:signature`;
