import type { StudyCard } from '../core/types/study';
import type { BuddyLine } from '../data/buddyLines';

/**
 * The greeting on the home page, with a question about something the player studied in the
 * subject: a card they have seen, preferring the ones that gave them trouble. Chosen without
 * the model, so it works offline and is there at once.
 */
export interface RecallWords {
  /** For a Japanese subject, written in Japanese. */
  ja: (word: string) => string;
  en: (word: string) => string;
}

const TOP = 5;

/** The studied cards, hardest first: most lapses, then least stable, then the longest since seen. */
export function studiedHardestFirst(cards: StudyCard[]): StudyCard[] {
  return cards
    .filter((c) => c.state !== 'new' && !c.suspended && c.front.trim().length > 0 && c.front.trim().length <= 24)
    .sort((a, b) => b.lapses - a.lapses || a.stability - b.stability || (a.lastReview ?? '').localeCompare(b.lastReview ?? ''));
}

/** One of the hardest few, by `pick` (0 to 1): the same all session, another next time. */
export function cardToRecall(cards: StudyCard[], pick: number): StudyCard | null {
  const hard = studiedHardestFirst(cards).slice(0, TOP);
  return hard.length ? hard[Math.min(hard.length - 1, Math.floor(pick * hard.length))] : null;
}

export function greetingWithRecall(greeting: BuddyLine, card: StudyCard | null, subjectLanguage: string, words: RecallWords): BuddyLine {
  if (!card) return greeting;
  const word = card.front.trim();
  return {
    jp: subjectLanguage === 'ja' ? `${greeting.jp} ${words.ja(word)}` : greeting.jp,
    en: `${greeting.en} ${words.en(word)}`,
  };
}
