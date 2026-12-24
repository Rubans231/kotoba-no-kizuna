import type { ChatMessage } from '../core/types/chat';
import type { Rarity } from '../core/types/companion';
import { DEFAULT_TALENTS } from './talents';
import type { TalentState } from './talents';

/*
 * Pure rules of the collection: how many characters fit, what a sale pays,
 * the skill tree that extra copies pay for, and the chats of one companion.
 */

/** How many different characters the player can keep. */
export const COLLECTION_LIMIT = 30;

/** What the player keeps about their characters, in settings.collection. */
export interface CollectionState {
  /** Copies owned of a character; absent means one. */
  copies: Record<string, number>;
  /** Skills bought under the old rules, by character: turned into resonance once (src/lib/talentActions.ts). */
  skills: Record<string, string[]>;
  /** Resonance and the ranks of each companion's talents (src/lib/talents.ts). */
  talents: TalentState;
  /** Whether the old skills and abilities have been turned into resonance. */
  talentsFrom?: 'old-rules';
  /** Characters sold the moment they arrive. */
  autoSell: string[];
  /** The player closed the "make room" notice, and is not asked again until the count changes. */
  dismissedAt: number | null;
  /** The chat open with each companion, and the names the player gave chats. */
  chats: { current: Record<string, string>; names: Record<string, string> };
}

export const DEFAULT_COLLECTION: CollectionState = {
  copies: {},
  skills: {},
  talents: DEFAULT_TALENTS,
  autoSell: [],
  dismissedAt: null,
  chats: { current: {}, names: {} },
};

export const copiesOf = (state: CollectionState, characterId: string): number => Math.max(1, state.copies[characterId] ?? 1);

// ---------------------------------------------------------------------------
// Selling
// ---------------------------------------------------------------------------

const BASE_VALUE: Record<Rarity, number> = { 1: 5, 2: 10, 3: 40, 4: 120, 5: 400 };

/**
 * What one copy pays. A spare copy is worth more than the last one: the more
 * copies she has, the more each of the extras brings, up to double. Skills
 * that raise the price count too.
 */
export function copyValue(rarity: Rarity, copies: number, bonus = 0): number {
  const spare = Math.max(0, copies - 1);
  const factor = copies > 1 ? 1 + Math.min(spare, 4) * 0.25 : 1;
  return Math.round(BASE_VALUE[rarity] * factor * (1 + bonus));
}

/** What selling `count` copies of a character who has `copies` pays, one after another. */
export function saleValue(rarity: Rarity, copies: number, count: number, bonus = 0): number {
  let total = 0;
  for (let left = copies; left > copies - count && left > 0; left--) total += copyValue(rarity, left, bonus);
  return total;
}

// ---------------------------------------------------------------------------
// The skill tree
// ---------------------------------------------------------------------------

export interface Skill {
  id: string;
  name: string;
  description: string;
  cost: number;
  requires: string[];
  /** Extra share of the bond earned by talking with her. */
  bondXp?: number;
  /** Extra share of what she sells for. */
  sellBonus?: number;
  /** Said to the model in her prompt, so the skill is something she does. */
  teaching?: string;
}

/** One skill point for every copy after the first. */
export const SKILLS: Skill[] = [
  { id: 'warm', name: 'Warm-hearted', description: 'Grows close faster: +15% bond from talking with her.', cost: 1, requires: [], bondXp: 0.15 },
  {
    id: 'examples',
    name: 'Show, don\'t tell',
    description: 'Gives one more example sentence with every new word.',
    cost: 1,
    requires: [],
    teaching: 'For every new word, give one extra example sentence in the mnemonic or nuance.',
  },
  {
    id: 'patient',
    name: 'Patient teacher',
    description: 'When you get something wrong she explains it again, more gently, in other words.',
    cost: 2,
    requires: ['warm'],
    teaching: 'When the player gets something wrong, explain it again in different words, gently, and never make them feel bad about it.',
  },
  {
    id: 'practice',
    name: 'Practice makes perfect',
    description: 'Ends her turns with one short exercise on what you just learned.',
    cost: 2,
    requires: ['examples'],
    teaching: 'End your reply with one short practice question about a word you just taught.',
  },
  {
    id: 'devoted',
    name: 'Devoted',
    description: '+25% bond from talking, and she sells for 20% more.',
    cost: 3,
    requires: ['patient', 'practice'],
    bondXp: 0.25,
    sellBonus: 0.2,
  },
];

export const skillById = (id: string): Skill | undefined => SKILLS.find((s) => s.id === id);

export const skillPoints = (state: CollectionState, characterId: string): number => {
  const spent = (state.skills[characterId] ?? []).reduce((sum, id) => sum + (skillById(id)?.cost ?? 0), 0);
  return copiesOf(state, characterId) - 1 - spent;
};

export type SkillStatus = 'bought' | 'available' | 'locked' | 'unaffordable';

export function skillStatus(state: CollectionState, characterId: string, skill: Skill): SkillStatus {
  const own = state.skills[characterId] ?? [];
  if (own.includes(skill.id)) return 'bought';
  if (!skill.requires.every((id) => own.includes(id))) return 'locked';
  return skillPoints(state, characterId) >= skill.cost ? 'available' : 'unaffordable';
}

/** Selling copies can leave more skills than points; the last bought go first. */
export function skillsAfterSale(state: CollectionState, characterId: string, copiesLeft: number): string[] {
  const own = [...(state.skills[characterId] ?? [])];
  const points = () => copiesLeft - 1 - own.reduce((sum, id) => sum + (skillById(id)?.cost ?? 0), 0);
  while (own.length > 0 && points() < 0) own.pop();
  return own;
}

export interface SkillEffects {
  bondXp: number;
  sellBonus: number;
  teaching: string[];
}

export function skillEffects(state: CollectionState, characterId: string): SkillEffects {
  const bought = (state.skills[characterId] ?? []).flatMap((id) => skillById(id) ?? []);
  return {
    bondXp: bought.reduce((sum, s) => sum + (s.bondXp ?? 0), 0),
    sellBonus: bought.reduce((sum, s) => sum + (s.sellBonus ?? 0), 0),
    teaching: bought.flatMap((s) => s.teaching ?? []),
  };
}

// ---------------------------------------------------------------------------
// Chats of one companion
// ---------------------------------------------------------------------------

/** The first chat of a companion about a subject: what there was before there could be more. */
export const firstChatId = (subjectId: string, instanceId: string): string => `${subjectId}:${instanceId}`;

export const newCompanionChatId = (subjectId: string, instanceId: string): string => `${firstChatId(subjectId, instanceId)}:${crypto.randomUUID()}`;

/** Whether this conversation is one of the chats with that companion (any subject). */
export function isChatWith(conversation: string, instanceId: string): boolean {
  const [subject, instance] = conversation.split(':');
  return Boolean(subject) && instance === instanceId;
}

export interface CompanionChat {
  id: string;
  title: string;
  messages: number;
  lastAt: string;
}

const TITLE_CHARS = 48;

export function summarizeCompanionChats(
  conversations: Record<string, ChatMessage[]>,
  subjectId: string,
  instanceId: string,
  names: Record<string, string>,
): CompanionChat[] {
  const first = firstChatId(subjectId, instanceId);
  return Object.entries(conversations)
    .filter(([id, messages]) => messages.length > 0 && (id === first || id.startsWith(`${first}:`)))
    .map(([id, messages]) => {
      const said = (messages.find((m) => m.sender === 'player') ?? messages[0]).text.replace(/\s+/g, ' ').trim();
      const title = names[id]?.trim() || (said.length > TITLE_CHARS ? `${said.slice(0, TITLE_CHARS - 1).trimEnd()}…` : said) || 'New chat';
      return { id, title, messages: messages.length, lastAt: messages[messages.length - 1].createdAt };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/**
 * What the player said in the other chats with her: she is the same person
 * in every one, so a new chat starts with what she already knows of them.
 */
export function earlierChatsWith(
  conversations: Record<string, ChatMessage[]>,
  subjectId: string,
  instanceId: string,
  current: string,
  maxChars: number,
): string {
  const lines: string[] = [];
  let left = maxChars;
  for (const chat of summarizeCompanionChats(conversations, subjectId, instanceId, {}).filter((c) => c.id !== current).slice(0, 4)) {
    const said = conversations[chat.id]
      .filter((m) => m.sender === 'player')
      .slice(-4)
      .map((m) => `"${m.text.replace(/\s+/g, ' ').trim().slice(0, 150)}"`);
    if (said.length === 0) continue;
    const block = `- ${chat.lastAt.slice(0, 10)}: the player said ${said.join('; ')}`;
    if (block.length > left) break;
    lines.push(block);
    left -= block.length;
  }
  return lines.join('\n');
}
