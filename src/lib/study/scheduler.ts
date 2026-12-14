import { fsrs, State } from 'ts-fsrs';
import type { Card as FsrsCard, FSRS, StepUnit } from 'ts-fsrs';
import type { CardState, Rating, StudyCard, StudyOptions } from '../../core/types/study';

/**
 * Scheduling with FSRS, which needs fewer reviews than SM-2 for the same
 * recall. `desiredRetention` is the knob: higher means more reviews.
 */

const TO_FSRS: Record<CardState, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};
const FROM_FSRS: Record<State, CardState> = {
  [State.New]: 'new',
  [State.Learning]: 'learning',
  [State.Review]: 'review',
  [State.Relearning]: 'relearning',
};

/** "1m 10m" to steps; null if it can't be read. */
export function parseSteps(text: string): StepUnit[] | null {
  const steps = text.split(/[\s,]+/).filter(Boolean);
  return steps.every((step) => /^[1-9]\d*[mhd]$/.test(step)) ? (steps as StepUnit[]) : null;
}

function schedulerFor(options: StudyOptions): FSRS {
  return fsrs({
    request_retention: options.desiredRetention,
    maximum_interval: options.maxIntervalDays,
    enable_fuzz: true, // spreads cards learned together over neighbouring days
    learning_steps: parseSteps(options.learningSteps) ?? [],
    relearning_steps: parseSteps(options.relearningSteps) ?? [],
  });
}

function toFsrs(card: StudyCard): FsrsCard {
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: 0,
    scheduled_days: card.scheduledDays,
    learning_steps: card.step,
    reps: card.reps,
    lapses: card.lapses,
    state: TO_FSRS[card.state],
    last_review: card.lastReview ? new Date(card.lastReview) : undefined,
  };
}

export const LEECH_TAG = 'leech';

/** Tagged on the threshold, then again every half threshold. */
function isLeech(lapses: number, threshold: number): boolean {
  return threshold > 0 && lapses >= threshold && (lapses - threshold) % Math.max(1, Math.ceil(threshold / 2)) === 0;
}

/** The card after each possible rating. */
export function previewRatings(card: StudyCard, options: StudyOptions, now: Date): Record<Rating, StudyCard> {
  const outcomes = schedulerFor(options).repeat(toFsrs(card), now);
  const after = (rating: Rating): StudyCard => {
    const next = outcomes[rating].card;
    const leech = next.lapses > card.lapses && isLeech(next.lapses, options.leechThreshold);
    return {
      ...card,
      state: FROM_FSRS[next.state],
      due: next.due.toISOString(),
      stability: next.stability,
      difficulty: next.difficulty,
      scheduledDays: next.scheduled_days,
      step: next.learning_steps,
      reps: next.reps,
      lapses: next.lapses,
      lastReview: now.toISOString(),
      tags: leech && !card.tags.includes(LEECH_TAG) ? [...card.tags, LEECH_TAG] : card.tags,
      suspended: card.suspended || (leech && options.leechAction === 'suspend'),
      updatedAt: now.toISOString(),
    };
  };
  return { 1: after(1), 2: after(2), 3: after(3), 4: after(4) };
}

/** Time until `due`, short enough for a button: "10m", "3d", "2.1mo". */
export function formatInterval(due: string, now: Date): string {
  const minutes = Math.max(1, Math.round((new Date(due).getTime() - now.getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 31) return `${Math.round(days)}d`;
  if (days < 365) return `${(days / 30.4).toFixed(1)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

/** Forgets everything learned about a card, so that it starts over as new. */
export function resetSchedule(card: StudyCard, now: Date): StudyCard {
  return {
    ...card,
    state: 'new',
    due: now.toISOString(),
    stability: 0,
    difficulty: 0,
    scheduledDays: 0,
    step: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    suspended: false,
    buriedUntil: null,
    tags: card.tags.filter((tag) => tag !== LEECH_TAG),
    updatedAt: now.toISOString(),
  };
}
