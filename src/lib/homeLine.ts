import type { StudyCard } from '../core/types/study';
import type { BuddyLine } from '../data/buddyLines';

/**
 * The greeting on the home page, with a question about something the player studied in the
 * subject: a card they have seen, preferring the ones that gave them trouble. Chosen without
 * the model, so it works offline and is there at once. In the language of the subject.
 */

/** "Do you remember ...?" in each language that has lines: as said, and how it is read (from the card's reading). */
const RECALL: Record<string, (word: string, reading: string) => { say: string; reading?: string }> = {
  ja: (word, reading) => ({ say: `「${word}」、覚えてる？`, reading: `「${reading || word}」、おぼえてる？` }),
  zh: (word, reading) => ({ say: `“${word}”，还记得吗？`, reading: `“${reading || word}”, hái jìde ma?` }),
  ko: (word) => ({ say: `'${word}', 기억나?` }),
  es: (word) => ({ say: `¿Te acuerdas de «${word}»?` }),
  fr: (word) => ({ say: `Tu te souviens de « ${word} » ?` }),
  de: (word) => ({ say: `Erinnerst du dich an „${word}“?` }),
};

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

/**
 * The greeting and the question about the card, in the subject's language
 * (English for one that isn't a language, or without lines in it); `english`
 * asks it in English, for the meaning. A reading is kept only while it is
 * one: for Japanese, kana only; for Chinese, without hanzi. Pure.
 */
export function greetingWithRecall(greeting: BuddyLine, card: StudyCard | null, subjectLanguage: string, english: (word: string) => string): BuddyLine {
  if (!card) return greeting;
  const word = card.front.trim();
  const ask = RECALL[subjectLanguage];
  const en = `${greeting.en} ${english(word)}`;
  // English only: the line is its own meaning.
  if (!ask || greeting.say === greeting.en) return { say: en, en };
  const question = ask(word, card.reading.trim());
  const reading = question.reading ? `${greeting.reading ?? greeting.say} ${question.reading}` : undefined;
  const readable = reading && !/\p{Script=Han}/u.test(reading);
  return { say: `${greeting.say} ${question.say}`, ...(readable && { reading }), en };
}
