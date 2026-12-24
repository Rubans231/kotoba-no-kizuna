import { useBoundStore } from '../../store/useBoundStore';
import { HEADMASTER_VOICE } from '../../data/voices';
import { resolvePersona } from '../personaResolver';
import { allFindings, retentionEvidence } from './findings';
import type { Finding } from './findings';

type Store = ReturnType<typeof useBoundStore.getState>;
/** What the findings rest on. */
export type LearnerEvidence = Pick<Store, 'reviews' | 'cards' | 'observations' | 'proceduralCharacters'>;

/** What is known, now, from the player's reviews and conversations. */
export function currentFindings({ reviews, cards, observations, proceduralCharacters }: LearnerEvidence = useBoundStore.getState()): Finding[] {
  const nameOf = (characterId: string) =>
    characterId === HEADMASTER_VOICE ? 'the headmaster' : resolvePersona(characterId, proceduralCharacters)?.displayName;
  return allFindings({ reviews, cards, nameOf, now: new Date() }, observations);
}

/** How much there is to go on, for when nothing is known yet. */
export function evidenceSoFar({ reviews, cards, observations }: LearnerEvidence): { reviews: number; messages: number; answers: number } {
  return {
    reviews: retentionEvidence({ reviews, cards, nameOf: () => undefined, now: new Date() }).reviews,
    messages: observations.filter((o) => o.kind === 'state').length,
    answers: observations.filter((o) => o.kind === 'answer').length,
  };
}

/** For a teacher's instructions: only what was measured, never more. Empty when nothing is known yet. */
export function findingsForPrompt(findings: Finding[]): string {
  if (findings.length === 0) return '';
  return `\n\nWHAT IS KNOWN ABOUT HOW THIS LEARNER LEARNS (measured from their own reviews and conversations; act on it, and don't assume anything beyond it):\n${findings.map((f) => `- ${f.text}`).join('\n')}`;
}
