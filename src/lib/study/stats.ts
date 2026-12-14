import type { ReviewEntry, StudyCard } from '../../core/types/study';
import { addDays, dayKey } from './day';

/** A card with an interval of three weeks or more counts as known well. */
export const MATURE_DAYS = 21;

export interface ReviewSummary {
  cards: number;
  minutes: number;
  secondsPerCard: number;
  /** Share of scheduled reviews that were remembered; null without any. */
  retention: number | null;
}

export function summarize(reviews: ReviewEntry[]): ReviewSummary {
  const ms = reviews.reduce((sum, r) => sum + r.durationMs, 0);
  const scheduled = reviews.filter((r) => r.stateBefore === 'review' && !r.practice);
  return {
    cards: reviews.length,
    minutes: ms / 60_000,
    secondsPerCard: reviews.length ? ms / 1000 / reviews.length : 0,
    retention: scheduled.length ? scheduled.filter((r) => r.rating > 1).length / scheduled.length : null,
  };
}

export function countByDay(reviews: ReviewEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { day } of reviews) counts.set(day, (counts.get(day) ?? 0) + 1);
  return counts;
}

export interface DeckProgress {
  total: number;
  fresh: number;
  learning: number;
  young: number;
  mature: number;
  suspended: number;
  /** Everything past the learning steps. */
  learned: number;
}

export function deckProgress(cards: StudyCard[]): DeckProgress {
  const p: DeckProgress = { total: cards.length, fresh: 0, learning: 0, young: 0, mature: 0, suspended: 0, learned: 0 };
  for (const card of cards) {
    if (card.suspended) p.suspended++;
    if (card.state === 'new') p.fresh++;
    else if (card.state === 'learning') p.learning++;
    else if (card.state === 'relearning') {
      p.learning++;
      p.learned++;
    } else {
      p.learned++;
      if (card.scheduledDays >= MATURE_DAYS) p.mature++;
      else p.young++;
    }
  }
  return p;
}

/** Cards due on each of the next days. Overdue ones count for today. */
export function forecast(cards: StudyCard[], today: string, days: number, startHour: number): { day: string; count: number }[] {
  const result = Array.from({ length: days }, (_, i) => ({ day: addDays(today, i), count: 0 }));
  const byDay = new Map(result.map((entry) => [entry.day, entry]));
  for (const card of cards) {
    if (card.suspended || card.state === 'new') continue;
    const due = dayKey(new Date(card.due), startHour);
    const entry = due <= today ? result[0] : byDay.get(due);
    if (entry) entry.count++;
  }
  return result;
}

/** The cards that are hardest to remember, hardest first. */
export function trickyCards(cards: StudyCard[], count: number): StudyCard[] {
  const HARD = 7;
  return cards
    .filter((card) => !card.suspended && card.state !== 'new' && (card.lapses > 0 || card.difficulty >= HARD))
    .sort((a, b) => b.lapses - a.lapses || b.difficulty - a.difficulty)
    .slice(0, count);
}
