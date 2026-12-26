/**
 * Quests in the city: each companion waiting in a district has an errand for
 * the player, and each errand is learning done by walking around. Bring her
 * a drink (bought from a machine labelled in the language), ask passers-by in
 * another district, read the shop signs, or answer her quiz from your deck.
 *
 * What she says of it (its title, how she asks) is in the language being
 * learned, with its reading and meaning (questLines.ts).
 *
 * Pure: the city reports what happened (QuestEvent), `advance` moves the
 * quest on, and `objective` says what to do next and where. Saved per subject
 * in settings.world.quests.
 */

import type { Said } from '../immersion';
import { counted, questLine } from './questLines';
import type { QuestLine } from './questLines';

export type Step =
  | { kind: 'buy' }
  | { kind: 'give'; to: string }
  | { kind: 'go'; district: number }
  | { kind: 'ask'; district: number; count: number }
  | { kind: 'read'; count: number }
  | { kind: 'return'; to: string }
  | { kind: 'quiz'; to: string; count: number };

export type QuestEvent =
  | { kind: 'bought' }
  | { kind: 'gave'; to: string }
  | { kind: 'arrived'; district: number }
  /** Talked to a passer-by, in this district if in one. */
  | { kind: 'asked'; district: number | null }
  | { kind: 'read' }
  | { kind: 'talked'; to: string }
  | { kind: 'quizzed'; to: string; right: boolean };

export interface Quest {
  id: string;
  giver: string;
  giverName: string;
  /** In the language being learned, with its reading and meaning. */
  title: Said;
  /** What she says when she gives it, in the language. */
  intro: Said;
  steps: Step[];
  reward: { xp: number; shards: number; bond: number };
}

export interface QuestProgress {
  id: string;
  step: number;
  /** Within a step that counts (ask, read, quiz). */
  count: number;
}

export interface QuestLog {
  active: QuestProgress | null;
  done: string[];
}

export const NO_QUESTS: QuestLog = { active: null, done: [] };

interface Giver {
  id: string;
  name: string;
  /** The district she waits in. */
  district: number;
}

/** Her errand: one of four kinds, by her place in the list, so each companion has a different one. What she says is in `language` ('' for English). Pure. */
export function questsFor(subjectId: string, districts: { name: string }[], givers: Giver[], language = ''): Quest[] {
  return givers.map((giver, i) => {
    const id = `${subjectId}:${giver.id}`;
    const here = districts[giver.district]?.name ?? 'here';
    // Somewhere else to send the player: the next district over, not hers.
    const elsewhere = districts.length > 1 ? (giver.district + 1) % districts.length : giver.district;
    const reward = { xp: 60, shards: 15, bond: 15 };
    const says = (kind: 0 | 1 | 2 | 3, place: string) => {
      const slots = { name: giver.name, place };
      return { title: questLine(language, `title${kind}`, slots), intro: questLine(language, `intro${kind}`, slots) };
    };
    switch (i % 4) {
      case 0:
        return { id, giver: giver.id, giverName: giver.name, ...says(0, here), steps: [{ kind: 'buy' }, { kind: 'give', to: giver.id }], reward };
      case 1:
        return {
          id,
          giver: giver.id,
          giverName: giver.name,
          ...says(1, districts[elsewhere]?.name ?? 'town'),
          steps: [{ kind: 'go', district: elsewhere }, { kind: 'ask', district: elsewhere, count: 3 }, { kind: 'return', to: giver.id }],
          reward: { ...reward, xp: 80 },
        };
      case 2:
        return { id, giver: giver.id, giverName: giver.name, ...says(2, here), steps: [{ kind: 'read', count: 3 }, { kind: 'return', to: giver.id }], reward };
      default:
        return { id, giver: giver.id, giverName: giver.name, ...says(3, here), steps: [{ kind: 'quiz', to: giver.id, count: 3 }], reward: { ...reward, xp: 90, shards: 20 } };
    }
  });
}

/** What an event does to a quest in progress: the next step, a count up, or done. Pure. */
export function advance(quest: Quest, progress: QuestProgress, event: QuestEvent): { progress: QuestProgress; done: boolean; changed: boolean } {
  const step = quest.steps[progress.step];
  const next = (): { progress: QuestProgress; done: boolean; changed: boolean } => {
    const moved = { id: progress.id, step: progress.step + 1, count: 0 };
    return { progress: moved, done: moved.step >= quest.steps.length, changed: true };
  };
  const count = (needed: number) => {
    const counted = progress.count + 1;
    return counted >= needed ? next() : { progress: { ...progress, count: counted }, done: false, changed: true };
  };
  const same = { progress, done: false, changed: false };
  if (!step) return { progress, done: true, changed: false };
  switch (step.kind) {
    case 'buy':
      return event.kind === 'bought' ? next() : same;
    case 'give':
      return event.kind === 'gave' && event.to === step.to ? next() : same;
    case 'go':
      return event.kind === 'arrived' && event.district === step.district ? next() : same;
    case 'ask':
      return event.kind === 'asked' && event.district === step.district ? count(step.count) : same;
    case 'read':
      return event.kind === 'read' ? count(step.count) : same;
    case 'return':
      return event.kind === 'talked' && event.to === step.to ? next() : same;
    case 'quiz':
      return event.kind === 'quizzed' && event.to === step.to && event.right ? count(step.count) : same;
  }
}

export interface Objective {
  /** In English. */
  text: string;
  /** The same in the language being learned, with its reading and meaning. */
  said: Said;
  /** Where the beacon stands: a district, or the giver; null when anywhere will do. */
  target: { district: number } | { person: string } | { nearest: 'vending' } | null;
}

/** What to do now, in words (in `language`, '' for English), and where. Pure. */
export function objective(quest: Quest, progress: QuestProgress, districts: { name: string }[], language = ''): Objective {
  const step = quest.steps[progress.step];
  const slots = { name: quest.giverName, place: step && 'district' in step ? (districts[step.district]?.name ?? 'the district') : undefined };
  const say = (key: QuestLine, count?: number): Said => (count === undefined ? questLine(language, key, slots) : counted(questLine(language, key, slots), progress.count, count));
  const to = (said: Said, target: Objective['target']): Objective => ({ text: said.meaning ?? said.say, said, target });
  if (!step) return to(say('objDone'), null);
  switch (step.kind) {
    case 'buy':
      return to(say('objBuy'), { nearest: 'vending' });
    case 'give':
      return to(say('objGive'), { person: step.to });
    case 'go':
      return to(say('objGo'), { district: step.district });
    case 'ask':
      return to(say('objAsk', step.count), { district: step.district });
    case 'read':
      return to(say('objRead', step.count), null);
    case 'return':
      return to(say('objReturn'), { person: step.to });
    case 'quiz':
      return to(say('objQuiz', step.count), { person: step.to });
  }
}

/** A quiz question from the deck: the right answer among three others. Pure but for `random`. */
export function quizQuestion(cards: { front: string; back: string }[], random: () => number): { front: string; choices: string[]; answer: number } | null {
  const usable = cards.filter((c) => c.front.trim() && c.back.trim());
  if (usable.length < 2) return null;
  const asked = usable[Math.floor(random() * usable.length)];
  const others = [...new Set(usable.filter((c) => c.back !== asked.back).map((c) => c.back))].sort(() => random() - 0.5).slice(0, 3);
  const choices = [...others, asked.back].sort(() => random() - 0.5);
  return { front: asked.front, choices, answer: choices.indexOf(asked.back) };
}
