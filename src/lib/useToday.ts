import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useBoundStore } from '../store/useBoundStore';
import { cardsForToday } from './study/queue';
import type { DeckCards } from './study/queue';
import { childrenOf } from './study/decks';
import { studyDataFrom } from './studyActions';
import { useNow } from './useNow';

const NOTHING: DeckCards = { fresh: [], learning: [], review: [] };

/** What is left to study today: by deck, and in all of them together. */
export function useTodayCards(): { byDeck: Record<string, DeckCards>; all: DeckCards } {
  const state = useBoundStore(
    useShallow((s) => ({ decks: s.decks, cards: s.cards, reviews: s.reviews, settings: s.settings })),
  );
  const minute = useNow(60_000);
  return useMemo(() => {
    const byDeck = cardsForToday(studyDataFrom(state), new Date());
    const roots = childrenOf(state.decks, null).map((deck) => byDeck[deck.id] ?? NOTHING);
    return {
      byDeck,
      all: {
        fresh: roots.flatMap((d) => d.fresh),
        learning: roots.flatMap((d) => d.learning),
        review: roots.flatMap((d) => d.review),
      },
    };
    // `minute`: cards become due as time passes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, minute]);
}

export function countCards(cards: DeckCards | undefined): number {
  return cards ? cards.fresh.length + cards.learning.length + cards.review.length : 0;
}
