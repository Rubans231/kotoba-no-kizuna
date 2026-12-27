import { NO_TICS } from './immersion';
import type { ChatMessage } from '../core/types/chat';
import { humanGap } from './life';

/**
 * Auto conversation (setting autoTalk, the Auto switch in the chat): the
 * player doesn't have to answer every line. When they stay silent, a note of
 * it goes to the model as a hidden turn, and she reacts like a person: after
 * a question she asks again, more simply; then checks whether they really
 * don't want to answer; then lets it go, in her own way, and moves on. After
 * anything else she goes on by herself for a few steps. Then she waits for
 * them. Also used when the player comes back after a while.
 *
 * The player can cut in at any time by typing or speaking: she stops and
 * listens (interruptNote in src/lib/chat.ts).
 */

/**
 * One ongoing conversation, not a string of separate lessons: without this a
 * small model starts each turn afresh, jumps topics and thanks the player
 * for what they never said.
 */
export const CONVERSATION_RULES = `ONE CONVERSATION: the messages above are what was just said between you, and this is the middle of it. Talk like a real person would: pick up from your own last line and from what they just said, answer what they actually asked, and let each turn follow from the one before, referring back naturally ("like the cushion words we just talked about"). Don't restart, greet again, or jump to something unrelated unless they do; to change topic, bridge to it. Never thank them for, agree with, or answer something they didn't say. ${NO_TICS} Look at how your last turns began, and begin differently.`;

export const BRACKET_RULES = `NOTES IN BRACKETS: a message in [square brackets] is not something the player said: they said nothing, it only tells you what is happening (they stay silent, they just came back). Never thank them, agree with them or answer them as if they had spoken. Never quote it or mention brackets; react to the situation naturally, in character, as a real person in the room would. Silence after your question: ask again more simply; if still nothing, check whether they really don't want to answer (the way you would say "you really don't wanna answer?"); if still nothing, let the question go in your own way and move on. Always in your own personality and voice: teasing, sulky, gentle, dry, whatever you are. Silence otherwise: go on by yourself from where you left off, with the next small step of what you were just talking about.`;

/** How many times she chases an unanswered question (ask again, check, let go), and goes on alone. */
export const MAX_NUDGES = 3;

/** Whether her last sentence asks something. */
export function isQuestion(text: string): boolean {
  const sentences = text.trim().match(/[^.!?。！？]+[.!?。！？]*["」』)）]*/g) ?? [];
  return /[?？]/.test(sentences.at(-1) ?? '');
}

/** The notes of silence since the player last really said something. Pure. */
export function nudgesSince(messages: ChatMessage[]): number {
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.sender === 'player') {
      if (!m.details.hidden) break;
      count++;
    }
  }
  return count;
}

export interface Nudge {
  kind: 'chase' | 'go-on';
  level: number;
  text: string;
}

const CHASE = [
  "[The player hasn't answered your question; they've been quiet for a while. Ask again, more simply, maybe with a hint.]",
  "[Still no answer. Check, in your own words and personality, whether they really don't want to answer, like \"You really don't wanna answer?\". Leave them an easy way in: a hint, or saying it's fine to guess.]",
  "[Still silent. Let the question go, the way you would: a little sulky, teasing, or kind, whatever fits you. Then move on by yourself to something else.]",
];
const GO_ON = "[The player is listening quietly and hasn't said anything. Go on by yourself from where you left off: the next small step of what you were just talking about, an example of it, a little story about it, or a question about it.]";

/** What the silence says now, if anything: nothing after she has waited enough, or when the last word isn't hers. Pure. */
export function nextNudge(messages: ChatMessage[]): Nudge | null {
  const last = messages.at(-1);
  if (!last || last.sender !== 'companion') return null;
  const done = nudgesSince(messages);
  if (done >= MAX_NUDGES) return null;
  if (isQuestion(last.text)) return { kind: 'chase', level: done + 1, text: CHASE[done] };
  // Going on alone, but not forever: after a few steps she asks them something anyway.
  return { kind: 'go-on', level: done + 1, text: GO_ON };
}

/** How long she waits in silence before the next nudge: time to read her line, longer each time she chases. Pure. */
export function silenceMs(text: string, nudge: Nudge): number {
  const reading = Math.min(12_000, text.length * 45);
  const patience = nudge.kind === 'chase' ? [10_000, 14_000, 18_000][nudge.level - 1] : 6_000;
  return reading + patience;
}

/** The note for coming back after a while, or null if it hasn't been long. Pure. */
export function welcomeBack(lastMessageAt: string | undefined, now: Date): string | null {
  if (!lastMessageAt) return null;
  const gap = now.getTime() - new Date(lastMessageAt).getTime();
  if (gap < 6 * 3_600_000) return null;
  return `[The player just opened the chat again, after ${humanGap(gap)} away. Speak first: greet them.]`;
}
