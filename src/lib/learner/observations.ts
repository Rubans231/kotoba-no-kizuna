import type { ChatMessage } from '../../core/types/chat';

/** How a message showed the player to be. Unclear unless their words clearly showed it. */
export const PLAYER_STATES = ['unclear', 'engaged', 'pleased', 'confused', 'frustrated', 'bored'] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];
/** Whether a message answered a question that checked what the player knew, and how well. */
export const ANSWER_CHECKS = ['none', 'correct', 'partly', 'wrong'] as const;
export type AnswerCheck = (typeof ANSWER_CHECKS)[number];

/** One thing seen about the player in a conversation (learning_observations). */
export interface Observation {
  id: string;
  at: string;
  subjectId: string;
  characterId: string;
  kind: 'state' | 'answer';
  value: PlayerState | Exclude<AnswerCheck, 'none'>;
  /** What the player was reacting to: the companion's turn before. */
  context: {
    replyChars: number;
    replyWords: number;
    /** Since the conversation started, with no pause of over half an hour. */
    sessionMinutes: number;
  };
}

/** A pause this long starts a new session. */
const SESSION_GAP_MS = 30 * 60_000;

function sessionMinutes(messages: ChatMessage[], at: number): number {
  let start = at;
  for (let i = messages.length - 1; i >= 0; i--) {
    const time = Date.parse(messages[i].createdAt);
    if (start - time > SESSION_GAP_MS) break;
    start = time;
  }
  return Math.round((at - start) / 60_000);
}

/**
 * What a reply's judgement says about the player's last message. `messages`
 * ends with that message. Values the model shouldn't have written are dropped.
 */
export function observe(
  messages: ChatMessage[],
  judged: { player_state: unknown; answer_check: unknown },
  who: { subjectId: string; characterId: string },
  now: Date,
): Observation[] {
  const last = messages.at(-1);
  if (!last || last.sender !== 'player') return [];
  const before = messages.slice(0, -1).findLast((m) => m.sender === 'companion');
  const context = {
    replyChars: before?.text.length ?? 0,
    replyWords: before?.details.vocab?.length ?? 0,
    sessionMinutes: sessionMinutes(messages, now.getTime()),
  };
  const base = { at: now.toISOString(), ...who, context };
  const seen: Observation[] = [];
  if ((PLAYER_STATES as readonly unknown[]).includes(judged.player_state)) {
    seen.push({ ...base, id: crypto.randomUUID(), kind: 'state', value: judged.player_state as PlayerState });
  }
  if ((ANSWER_CHECKS as readonly unknown[]).includes(judged.answer_check) && judged.answer_check !== 'none') {
    seen.push({ ...base, id: crypto.randomUUID(), kind: 'answer', value: judged.answer_check as Exclude<AnswerCheck, 'none'> });
  }
  return seen;
}
