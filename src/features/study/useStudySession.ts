import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { dayKey, endOfDay } from '../../lib/study/day';
import { resolveOptions, subtreeIds } from '../../lib/study/decks';
import { cardsForToday, isAvailable, nextCardId, sessionOrder } from '../../lib/study/queue';
import { previewRatings } from '../../lib/study/scheduler';
import { childrenOf } from '../../lib/study/decks';
import { recordReview, saveCards, studyDataFrom, undoReview } from '../../lib/studyActions';
import { ReviewCheers, cheer } from '../../lib/cheers';
import type { Rating, SessionRequest, StudyCard } from '../../core/types/study';

interface Step {
  card: StudyCard;
  order: string[];
  reviewId: string | null;
}

export interface Shown {
  card: StudyCard;
  /** Whether the back is the question. */
  reversed: boolean;
  startedAt: number;
}

/** Learning cards of this session that come up again today. */
function learningCards(deckId: string | null): StudyCard[] {
  const { decks, cards, settings } = useBoundStore.getState();
  const now = new Date();
  const ids = subtreeIds(decks, deckId);
  const dayEnd = endOfDay(dayKey(now, settings.dayStartHour), settings.dayStartHour);
  return Object.values(cards).filter(
    (card) =>
      (card.state === 'learning' || card.state === 'relearning') &&
      ids.has(card.deckId) &&
      isAvailable(card, now) &&
      new Date(card.due) < dayEnd,
  );
}

function initialOrder(request: SessionRequest): string[] {
  const state = useBoundStore.getState();
  if (request.kind === 'practice') return request.cardIds.filter((id) => state.cards[id]);
  const today = cardsForToday(studyDataFrom(state), new Date());
  const { study } = state.settings;
  if (request.deckId) {
    const cards = today[request.deckId];
    return cards ? sessionOrder(cards, resolveOptions(state.decks, request.deckId, study)) : [];
  }
  const roots = childrenOf(state.decks, null).map((deck) => today[deck.id]);
  return sessionOrder(
    { fresh: roots.flatMap((d) => d.fresh), learning: [], review: roots.flatMap((d) => d.review) },
    study,
  );
}

/** Goes through the cards of a session. Cards are only saved when they are rated. */
export function useStudySession(request: SessionRequest) {
  const practice = request.kind === 'practice';
  const deckId = request.kind === 'due' ? request.deckId : null;

  const show = useCallback(
    (order: string[]): Shown | null => {
      const { cards, decks, settings } = useBoundStore.getState();
      const id = nextCardId(order, practice ? [] : learningCards(deckId), new Date());
      const card = id ? cards[id] : undefined;
      if (!card) return null;
      const { prompt } = resolveOptions(decks, card.deckId, settings.study);
      // A card without an answer side can only be asked one way.
      const reversed = card.back !== '' && (prompt === 'back' || (prompt === 'either' && Math.random() < 0.5));
      return { card, reversed, startedAt: Date.now() };
    },
    [practice, deckId],
  );

  const [order, setOrder] = useState(() => initialOrder(request));
  const [shown, setShown] = useState(() => show(order));
  const [history, setHistory] = useState<Step[]>([]);
  const reviewIds = useRef<string[]>([]);
  const cheers = useRef(new ReviewCheers());
  // She sees you off at the start of a session with cards in it.
  useEffect(() => {
    if (order.length > 0) cheer('review_start');
    // Once, when the session opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The text may be edited while it is shown; the schedule is as it was.
  const live = useBoundStore((s) => (shown ? s.cards[shown.card.id] : undefined));
  const card = live ?? shown?.card;
  const options = useMemo(() => {
    const { decks, settings } = useBoundStore.getState();
    return resolveOptions(decks, card?.deckId ?? null, settings.study);
  }, [card?.deckId]);
  const preview = useMemo(() => (card && !practice ? previewRatings(card, options, new Date()) : null), [card, options, practice]);

  const advance = (nextOrder: string[]) => {
    // Drop cards deleted or put away meanwhile.
    const { cards } = useBoundStore.getState();
    const now = new Date();
    const valid = nextOrder.filter((id) => cards[id] && (practice || isAvailable(cards[id], now)));
    setOrder(valid);
    setShown(show(valid));
  };

  const rest = (id: string) => order.filter((other) => other !== id);

  const rate = (rating: Rating) => {
    if (!shown || !card) return;
    const entry = recordReview(card, rating, Date.now() - shown.startedAt, preview ? preview[rating] : null);
    // The favourite pops in now and then: a streak, a rough patch (src/lib/cheers.ts).
    const moment = cheers.current.rated(rating);
    if (moment) cheer(moment);
    if (rest(card.id).length === 0 && !(practice && rating === 1)) cheer('review_done');
    reviewIds.current.push(entry.id);
    setHistory((h) => [...h, { card, order, reviewId: entry.id }]);
    advance(practice && rating === 1 ? [...rest(card.id), card.id] : rest(card.id));
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    if (last.reviewId) {
      undoReview(last.card, last.reviewId);
      reviewIds.current = reviewIds.current.filter((id) => id !== last.reviewId);
    } else {
      saveCards([last.card]);
    }
    setHistory((h) => h.slice(0, -1));
    setOrder(last.order);
    setShown({ card: last.card, reversed: shown?.reversed ?? false, startedAt: Date.now() });
  };

  /** Puts the card away without an answer: `change` suspends, buries or deletes it. */
  const putAway = (change: (card: StudyCard) => void, undoable = true) => {
    if (!card) return;
    change(card);
    if (undoable) setHistory((h) => [...h, { card, order, reviewId: null }]);
    advance(rest(card.id));
  };

  /** Restarts the clock after a break, so that it isn't counted as thinking. */
  const restartClock = () => setShown((s) => s && { ...s, startedAt: Date.now() });

  const reviews = useBoundStore((s) => s.reviews);
  const done = useMemo(() => {
    const ids = new Set(reviewIds.current);
    return reviews.slice(-ids.size - 50).filter((r) => ids.has(r.id));
  }, [reviews]);

  return {
    practice,
    card,
    reversed: shown?.reversed ?? false,
    startedAt: shown?.startedAt ?? 0,
    options,
    preview,
    remaining: order.length,
    waiting: practice ? 0 : learningCards(deckId).length,
    done,
    canUndo: history.length > 0,
    rate,
    undo,
    putAway,
    restartClock,
    /** Looks again, e.g. when a learning step has become due after the end. */
    resume: () => advance(order),
  };
}
