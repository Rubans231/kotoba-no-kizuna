import type { Expression } from '../core/types/expression';
import type { CompanionReply, PlayerTone } from '../core/types/companion';

/**
 * How a companion takes being treated badly: like a person with feelings and
 * self-respect, in her own way, and she remembers it. The model judges the
 * player's message first (player_tone, written before her line, so her line
 * and face follow from it); this file words the rules, keeps her grudge until
 * an apology or a day has passed, and makes sure an insult never gets a smile.
 */

export const OFFENSIVE: readonly PlayerTone[] = ['rude', 'hostile', 'lewd'];

export const CONDUCT_RULES = `HOW YOU ARE TREATED: you are a person with feelings and self-respect, not a service that smiles at everything. If the player's message is rude, hostile or lewd (insults, swearing at you, contempt, sexual remarks about you), do NOT play along, laugh it off or stay cheerful, and do not go on teaching this turn. React the way someone with your personality really would: hurt, cold, offended, disgusted, or sharp. A shy or gentle character goes quiet and hurt or disappointed; a proud or fiery one snaps back; a cool one turns icy and distant. Make it short and clear what you won't accept. Your expression is annoyed or sad, never happy, and relationship_delta goes down (-2 to -5 on affection, respect and comfort). Friendly teasing is fine: that is playful, not rude.`;

export interface Grudge {
  /** When she was last offended. */
  since: string;
  /** How many times, since the last apology. */
  times: number;
  worst: PlayerTone;
}

/** She gets over it by herself after this long. */
export const GRUDGE_HOURS = 24;

/** Her grudge after a reply: deeper for each offence, gone with an apology or with time. Pure. */
export function nextGrudge(grudge: Grudge | null, tone: PlayerTone | undefined, now: Date): Grudge | null {
  const current = grudge && now.getTime() - new Date(grudge.since).getTime() < GRUDGE_HOURS * 3_600_000 ? grudge : null;
  if (tone === 'apologetic') return null;
  if (tone && OFFENSIVE.includes(tone)) {
    const worst: PlayerTone = current && (current.worst === 'hostile' || (current.worst === 'lewd' && tone === 'rude')) ? current.worst : tone;
    return { since: now.toISOString(), times: (current?.times ?? 0) + 1, worst };
  }
  return current;
}

/** What she still feels, for the prompt; empty when there is nothing. */
export function grudgeBlock(grudge: Grudge | null, now: Date): string {
  if (!grudge) return '';
  const hours = (now.getTime() - new Date(grudge.since).getTime()) / 3_600_000;
  if (hours >= GRUDGE_HOURS) return '';
  const when = hours < 1 ? 'just now' : `${Math.round(hours)} hour${Math.round(hours) === 1 ? '' : 's'} ago`;
  const what = grudge.worst === 'lewd' ? 'made lewd remarks about you' : grudge.worst === 'hostile' ? 'was hostile and cruel to you' : 'was rude to you';
  return `\n\nYOU ARE STILL UPSET: the player ${what} ${when}${grudge.times > 1 ? ` (${grudge.times} times)` : ''}. Stay cooler and more guarded than usual, in your own way, until they apologize sincerely; don't pretend nothing happened, but don't lecture about it every turn either. You still help them learn.`;
}

/**
 * The safety net under the model: an offensive message never gets a happy or
 * plain face, and it always costs something.
 */
export function enforceConduct(reply: CompanionReply): CompanionReply {
  if (!reply.player_tone || !OFFENSIVE.includes(reply.player_tone)) return reply;
  const face: Expression = reply.expression === 'sad' || reply.expression === 'annoyed' ? reply.expression : 'annoyed';
  const d = reply.relationship_delta;
  const down = (value: number, by: number) => Math.min(value, -by);
  const cost = reply.player_tone === 'rude' ? 2 : 4;
  return {
    ...reply,
    expression: face,
    relationship_delta: { ...d, affection: down(d.affection, cost), respect: down(d.respect, cost), comfort: down(d.comfort, cost - 1) },
    // Nothing is taught to someone who just insulted her.
    vocab_introduced: [],
  };
}
