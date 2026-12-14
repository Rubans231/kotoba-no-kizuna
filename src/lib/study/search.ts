import type { StudyCard } from '../../core/types/study';
import type { DeckMap } from './decks';
import { deckPath } from './decks';

/**
 * Card search as in Anki's browser. Every word must match somewhere on the
 * card. `tag:`, `deck:` and `is:` narrow it down, a leading `-` excludes, and
 * quotes keep words together.
 */
export function searchCards(cards: StudyCard[], decks: DeckMap, query: string, now: Date): StudyCard[] {
  const terms = [...query.toLowerCase().matchAll(/(-?)((?:\w+:)?)(?:"([^"]*)"|(\S+))/g)].map(
    ([, minus, field, quoted, plain]) => ({ exclude: minus === '-', field, text: quoted ?? plain ?? '' }),
  );
  return cards.filter((card) => terms.every((term) => matches(card, decks, term.field, term.text, now) !== term.exclude));
}

function matches(card: StudyCard, decks: DeckMap, field: string, text: string, now: Date): boolean {
  switch (field) {
    case 'tag:':
      return card.tags.some((tag) => tag.toLowerCase().includes(text));
    case 'deck:':
      return deckPath(decks, card.deckId).toLowerCase().includes(text);
    case 'is:':
      if (text === 'due') return card.state !== 'new' && !card.suspended && new Date(card.due) <= now;
      if (text === 'suspended') return card.suspended;
      if (text === 'learning') return card.state === 'learning' || card.state === 'relearning';
      return card.state === text;
    default:
      return [card.front, card.reading, card.back, card.notes, card.mnemonic, ...card.tags]
        .join('\n')
        .toLowerCase()
        .includes(field + text);
  }
}

/** Whether a typed answer is right, ignoring case, punctuation and small asides. */
export function isRightAnswer(typed: string, accepted: string[]): boolean {
  const clean = (text: string) =>
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/^(to|a|an|the) /, '')
      .trim();
  const answer = clean(typed);
  // "humility; modesty" accepts either.
  return answer !== '' && accepted.flatMap((text) => [text, ...text.split(/[;,/]/)]).some((text) => clean(text) === answer);
}
