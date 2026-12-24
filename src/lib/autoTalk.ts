import type { ChatMessage } from '../core/types/chat';
import { humanGap } from './life';

/**
 * Auto conversation (setting autoTalk, the Auto switch in the chat): the
 * player doesn't have to answer every line. When they stay silent, a note of
 * it goes to the model as a hidden turn, and she reacts like a person: after
 * a question she asks again, then more firmly, then shows she's annoyed at
 * being ignored, and waits; after anything else she goes on by herself for a
 * few steps. Also used when the player comes back after a while.
 */

export const BRACKET_RULES = `NOTES IN BRACKETS: a message in [square brackets] is not something the player said: it tells you what is happening (they stay silent, they just came back). Never quote it or mention brackets; react to the situation naturally, in character, as a real person in the room would. Silence after your question: you may ask again more simply, then more firmly, and in the end show, in your own way, that you're annoyed or hurt at being ignored, and say you'll wait. Silence otherwise: go on by yourself with the next small step.`;

/** How many times she chases an unanswered question, and goes on alone. */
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
  '[Still no answer. Ask once more, firmer: you are getting impatient, in your own way.]',
  "[Still silent. Show that you're annoyed or hurt at being ignored, in character, and say you'll wait for their answer.]",
];
const GO_ON = "[The player is listening quietly and hasn't said anything. Go on by yourself: the next small step, a little story, or something to ask them.]";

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
