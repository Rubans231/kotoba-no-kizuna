import { useMemo } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { childrenOf, subtreeIds } from '../../lib/study/decks';
import { deckProgress } from '../../lib/study/stats';
import type { DeckCards as TodayCards } from '../../lib/study/queue';
import { openDeck } from '../../lib/studyActions';
import { DeckCounts } from '../shell/DeckTree';
import { ProgressBar } from '../stats/ProgressBar';
import './home.css';
import '../study/study.css';

/** One card per topic, with how far along it is. */
export function DeckCards({ today }: { today: Record<string, TodayCards> }) {
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const topics = useMemo(() => {
    const all = Object.values(cards);
    return childrenOf(decks, null).map((deck) => {
      const ids = subtreeIds(decks, deck.id);
      return { deck, progress: deckProgress(all.filter((card) => ids.has(card.deckId))) };
    });
  }, [decks, cards]);

  return (
    <div className="topic-cards">
      {topics.map(({ deck, progress }) => (
        <button key={deck.id} className="card topic-card" onClick={() => openDeck(deck.id)}>
          <span className="row row--between">
            <strong>{deck.name}</strong>
            <DeckCounts cards={today[deck.id]} />
          </span>
          <ProgressBar progress={progress} />
          <span className="muted">
            {progress.learned} of {progress.total} learned
          </span>
        </button>
      ))}
    </div>
  );
}
