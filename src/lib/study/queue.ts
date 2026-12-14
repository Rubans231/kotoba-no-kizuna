import type { Deck, ReviewEntry, StudyCard, StudyOptions } from '../../core/types/study';
import { dayKey, endOfDay } from './day';
import { childrenOf, resolveOptions } from './decks';
import type { DeckMap } from './decks';

export interface StudyData {
  decks: DeckMap;
  cards: Record<string, StudyCard>;
  reviews: ReviewEntry[];
  defaults: StudyOptions;
  startHour: number;
  /** New cards added to a deck's limit for today only. */
  extraNew: Record<string, number>;
}

export interface DeckCards {
  fresh: StudyCard[];
  learning: StudyCard[];
  review: StudyCard[];
}

/** A card waiting for a learning step is shown early when there is nothing else to do. */
export const LEARN_AHEAD_MS = 20 * 60_000;

/** Stable pseudo-random order, so that a list doesn't reshuffle on every render. */
function shuffleKey(id: string, salt: string): number {
  let h = 2166136261;
  for (const c of id + salt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function isAvailable(card: StudyCard, now: Date): boolean {
  return !card.suspended && !(card.buriedUntil && new Date(card.buriedUntil) > now);
}

/**
 * What is left to study today in every deck, subdecks included. A deck's daily
 * limits cap everything below it, as in Anki.
 */
export function cardsForToday(data: StudyData, now: Date): Record<string, DeckCards> {
  const today = dayKey(now, data.startHour);
  const dayEnd = endOfDay(today, data.startHour);

  const own: Record<string, DeckCards> = {};
  for (const id of Object.keys(data.decks)) own[id] = { fresh: [], learning: [], review: [] };
  for (const card of Object.values(data.cards)) {
    const deck = own[card.deckId];
    if (!deck || !isAvailable(card, now)) continue;
    if (card.state === 'new') deck.fresh.push(card);
    else if (card.state === 'review') {
      if (new Date(card.due) < dayEnd) deck.review.push(card);
    } else if (new Date(card.due) < dayEnd) deck.learning.push(card);
  }

  const done: Record<string, { fresh: number; review: number }> = {};
  // Newest last, so stop at the first entry from an earlier day.
  for (let i = data.reviews.length - 1; i >= 0 && data.reviews[i].day === today; i--) {
    const entry = data.reviews[i];
    if (entry.practice) continue;
    const count = (done[entry.deckId] ??= { fresh: 0, review: 0 });
    if (entry.stateBefore === 'new') count.fresh++;
    else if (entry.stateBefore === 'review') count.review++;
  }

  const result: Record<string, DeckCards> = {};
  const doneBelow: Record<string, { fresh: number; review: number }> = {};
  const visit = (deck: Deck): void => {
    const options = resolveOptions(data.decks, deck.id, data.defaults);
    const total = { fresh: done[deck.id]?.fresh ?? 0, review: done[deck.id]?.review ?? 0 };
    const ownNew = [...own[deck.id].fresh].sort((a, b) =>
      options.newOrder === 'random' ? shuffleKey(a.id, today) - shuffleKey(b.id, today) : a.createdAt.localeCompare(b.createdAt),
    );
    const groups = [{ ...own[deck.id], fresh: ownNew }];
    for (const child of childrenOf(data.decks, deck.id)) {
      visit(child);
      groups.push(result[child.id]);
      total.fresh += doneBelow[child.id].fresh;
      total.review += doneBelow[child.id].review;
    }
    doneBelow[deck.id] = total;

    const reviewsLeft = Math.max(0, options.reviewsPerDay - total.review);
    // Oldest first, but shuffled within a day: a fixed order becomes a hint.
    const review = groups
      .flatMap((g) => g.review)
      .sort(
        (a, b) =>
          dayKey(new Date(a.due), data.startHour).localeCompare(dayKey(new Date(b.due), data.startHour)) ||
          shuffleKey(a.id, today) - shuffleKey(b.id, today),
      )
      .slice(0, reviewsLeft);
    let newLeft = Math.max(0, options.newPerDay + (data.extraNew[deck.id] ?? 0) - total.fresh);
    if (!options.newIgnoreReviewLimit) newLeft = Math.min(newLeft, reviewsLeft - review.length);
    result[deck.id] = {
      fresh: interleave(groups.map((g) => g.fresh)).slice(0, newLeft),
      learning: groups.flatMap((g) => g.learning).sort((a, b) => a.due.localeCompare(b.due)),
      review,
    };
  };
  for (const root of childrenOf(data.decks, null)) visit(root);
  return result;
}

/** Takes from each list in turn. */
function interleave<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => (i < list.length ? [list[i]] : []))).flat();
}

/** Spreads the shorter list evenly through the longer one. */
export function spread<T>(a: T[], b: T[]): T[] {
  const [long, short] = a.length >= b.length ? [a, b] : [b, a];
  const result = [...long];
  short.forEach((item, i) => result.splice(Math.floor(((i + 1) * long.length) / (short.length + 1)) + i, 0, item));
  return result;
}

/** The order for a session. Learning cards aren't in it: they come up when their step is due. */
export function sessionOrder(today: DeckCards, options: StudyOptions): string[] {
  const { fresh, review } = today;
  const ordered =
    options.mix === 'reviews_first'
      ? [...review, ...fresh]
      : options.mix === 'new_first'
        ? [...fresh, ...review]
        : spread(review, fresh);
  return ordered.map((card) => card.id);
}

/** The next card of a session: a due learning step, else the next in order, else a step that is nearly due. */
export function nextCardId(order: string[], learning: StudyCard[], now: Date): string | null {
  const [soonest] = [...learning].sort((a, b) => a.due.localeCompare(b.due));
  const wait = soonest ? new Date(soonest.due).getTime() - now.getTime() : Infinity;
  if (wait <= 0) return soonest.id;
  if (order.length > 0) return order[0];
  return wait <= LEARN_AHEAD_MS ? soonest.id : null;
}
