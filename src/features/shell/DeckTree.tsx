import { useState } from 'react';
import { ChevronRight, FileText, Layers } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { childrenOf, deckPath } from '../../lib/study/decks';
import { openDeck } from '../../lib/studyActions';
import type { DeckCards } from '../../lib/study/queue';
import type { Deck } from '../../core/types/study';

export function DeckCounts({ cards }: { cards: DeckCards | undefined }) {
  if (!cards) return null;
  const { fresh, learning, review } = cards;
  return (
    <span className="deck-counts">
      {fresh.length > 0 && <span className="pill pill--new" title="New">{fresh.length}</span>}
      {learning.length > 0 && <span className="pill pill--learning" title="Learning">{learning.length}</span>}
      {review.length > 0 && <span className="pill pill--review" title="To review">{review.length}</span>}
    </span>
  );
}

export function DeckTree({ today, filter }: { today: Record<string, DeckCards>; filter: string }) {
  const decks = useBoundStore((s) => s.decks);
  const openDeckId = useBoundStore((s) => (s.activeTab === 'decks' ? s.openDeckId : null));
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const row = (deck: Deck, depth: number, hasChildren: boolean, label = deck.name) => (
    <div key={deck.id} className={`deck-row ${deck.id === openDeckId ? 'deck-row--open' : ''}`} style={{ paddingLeft: depth * 18 }}>
      {hasChildren ? (
        <button
          className="deck-row__toggle"
          aria-label={closed.has(deck.id) ? `Show the decks in ${deck.name}` : `Hide the decks in ${deck.name}`}
          onClick={() =>
            setClosed((now) => {
              const next = new Set(now);
              if (!next.delete(deck.id)) next.add(deck.id);
              return next;
            })
          }
        >
          <ChevronRight size={14} className={`chevron ${closed.has(deck.id) ? '' : 'chevron--open'}`} />
        </button>
      ) : (
        <span className="deck-row__toggle" />
      )}
      <button className="deck-row__name" onClick={() => openDeck(deck.id)} title={label}>
        {hasChildren ? <Layers size={16} /> : <FileText size={16} />}
        <span>{label}</span>
      </button>
      <DeckCounts cards={today[deck.id]} />
    </div>
  );

  const branch = (parentId: string | null, depth: number): React.ReactNode[] =>
    childrenOf(decks, parentId).flatMap((deck) => {
      const hasChildren = childrenOf(decks, deck.id).length > 0;
      return [row(deck, depth, hasChildren), ...(hasChildren && !closed.has(deck.id) ? branch(deck.id, depth + 1) : [])];
    });

  const wanted = filter.trim().toLowerCase();
  const found = wanted ? Object.values(decks).filter((deck) => deckPath(decks, deck.id).toLowerCase().includes(wanted)) : null;
  return (
    <div className="deck-tree">
      {found ? found.map((deck) => row(deck, 0, false, deckPath(decks, deck.id))) : branch(null, 0)}
      {found?.length === 0 && <p className="muted">No deck has that name.</p>}
    </div>
  );
}
