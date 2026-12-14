import { useDeferredValue, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { deckPath } from '../../lib/study/decks';
import { searchCards } from '../../lib/study/search';
import { resetSchedule } from '../../lib/study/scheduler';
import { removeCards, saveCards, startSession } from '../../lib/studyActions';
import type { StudyCard } from '../../core/types/study';
import { DeckSelect } from '../shell/DeckSelect';
import { Modal } from '../shell/Modal';
import { CardEditor } from './CardEditor';
import '../../panels.css';
import './browse.css';

const PAGE_SIZE = 100;

const FILTERS = [
  { label: 'All', query: '' },
  { label: 'Due', query: 'is:due' },
  { label: 'New', query: 'is:new' },
  { label: 'Learning', query: 'is:learning' },
  { label: 'Leeches', query: 'tag:leech' },
  { label: 'Suspended', query: 'is:suspended' },
];

type SortKey = 'front' | 'back' | 'deck' | 'due' | 'lapses' | 'created';

function dueText(card: StudyCard): string {
  if (card.suspended) return 'suspended';
  if (card.state === 'new') return 'new';
  return new Date(card.due).toLocaleDateString('en', { day: 'numeric', month: 'short', year: '2-digit' });
}

/** Every card: search, edit, and change many at once. */
export function BrowsePage() {
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const query = useBoundStore((s) => s.browseQuery);
  const setQuery = useBoundStore((s) => s.setBrowseQuery);
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: 'created', descending: true });
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [confirming, setConfirming] = useState(false);

  // Typing stays smooth with thousands of cards.
  const search = useDeferredValue(query);
  const found = useMemo(() => {
    const value = (card: StudyCard): string | number => {
      switch (sort.key) {
        case 'deck':
          return deckPath(decks, card.deckId);
        case 'due':
          return card.state === 'new' ? `9${card.createdAt}` : card.due;
        case 'created':
          return card.createdAt;
        default:
          return card[sort.key];
      }
    };
    const order = sort.descending ? -1 : 1;
    return searchCards(Object.values(cards), decks, search, new Date())
      .map((card) => ({ card, key: value(card) }))
      .sort((a, b) => order * (typeof a.key === 'number' ? a.key - (b.key as number) : a.key.localeCompare(b.key as string)))
      .map(({ card }) => card);
  }, [cards, decks, search, sort]);

  const selected = found.filter((card) => selection.has(card.id));
  const allSelected = found.length > 0 && selected.length === found.length;
  const editing = editingId ? cards[editingId] : undefined;
  const changeSelected = (change: (card: StudyCard) => StudyCard) => {
    saveCards(selected.map(change));
    setSelection(new Set());
  };
  const changeQuery = (next: string) => {
    setQuery(next);
    setShown(PAGE_SIZE);
    setSelection(new Set());
    setConfirming(false);
  };

  const column = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined}>
      <button onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : key === 'lapses' })}>
        {label}
        {sort.key === key && (sort.descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
      </button>
    </th>
  );

  return (
    <div className="panel browse">
      <h2>Browse</h2>
      <input
        className="field"
        type="search"
        value={query}
        placeholder='Search all cards, or narrow down: deck:kanji tag:verb is:due -is:suspended "exact words"'
        aria-label="Search cards"
        onChange={(e) => changeQuery(e.target.value)}
      />
      <div className="row row--between" style={{ margin: '12px 0' }}>
        <span className="segmented">
          {FILTERS.map(({ label, query: q }) => (
            <button key={label} aria-pressed={query === q} onClick={() => changeQuery(q)}>
              {label}
            </button>
          ))}
        </span>
        <span className="muted">
          {found.length} card{found.length === 1 ? '' : 's'}
        </span>
      </div>

      {selected.length > 0 && (
        <div className="card row browse__bulk">
          <strong>{selected.length} selected</strong>
          <span style={{ width: 190 }}>
            <DeckSelect value="" none="Move to..." onChange={(deckId) => deckId && changeSelected((card) => ({ ...card, deckId }))} />
          </span>
          <button className="btn btn--small" onClick={() => startSession({ kind: 'practice', title: 'Selected cards', cardIds: selected.map((c) => c.id) })}>
            Practise
          </button>
          <button className="btn btn--small" onClick={() => changeSelected((card) => ({ ...card, suspended: !selected.every((c) => c.suspended) }))}>
            {selected.every((card) => card.suspended) ? 'Unsuspend' : 'Suspend'}
          </button>
          <button className="btn btn--small" onClick={() => changeSelected((card) => resetSchedule(card, new Date()))}>
            Start over
          </button>
          {confirming ? (
            <>
              <button
                className="btn btn--small btn--danger"
                onClick={() => {
                  removeCards(selected.map((card) => card.id));
                  setSelection(new Set());
                  setConfirming(false);
                }}
              >
                Delete {selected.length} for good
              </button>
              <button className="btn btn--small" onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <button className="btn btn--small btn--danger" onClick={() => setConfirming(true)}>
              Delete...
            </button>
          )}
        </div>
      )}

      {found.length === 0 ? (
        <p className="muted">Nothing matches.</p>
      ) : (
        <table className="browse__table">
          <thead>
            <tr>
              <th className="browse__check">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={allSelected}
                  onChange={() => setSelection(new Set(allSelected ? [] : found.map((card) => card.id)))}
                />
              </th>
              {column('front', 'Front')}
              {column('back', 'Back')}
              {column('deck', 'Deck')}
              {column('due', 'Due')}
              {column('lapses', 'Forgotten')}
            </tr>
          </thead>
          <tbody>
            {found.slice(0, shown).map((card) => (
              <tr key={card.id} className={card.suspended ? 'browse__suspended' : undefined} onClick={() => setEditingId(card.id)}>
                <td className="browse__check" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${card.front}`}
                    checked={selection.has(card.id)}
                    onChange={() =>
                      setSelection((now) => {
                        const next = new Set(now);
                        if (!next.delete(card.id)) next.add(card.id);
                        return next;
                      })
                    }
                  />
                </td>
                <td>
                  <button className="browse__front" onClick={() => setEditingId(card.id)}>
                    {card.front}
                  </button>
                  {card.reading && card.reading !== card.front && <small> {card.reading}</small>}
                </td>
                <td>{card.back || <span className="error-text">no answer</span>}</td>
                <td className="muted">{decks[card.deckId]?.name}</td>
                <td className="muted">{dueText(card)}</td>
                <td className="muted">{card.lapses || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {found.length > shown && (
        <button className="btn" style={{ marginTop: 12 }} onClick={() => setShown((n) => n + PAGE_SIZE)}>
          Show more
        </button>
      )}

      {editing && (
        <Modal label="Edit card" onClose={() => setEditingId(null)}>
          <CardEditor key={editing.id} card={editing} onClose={() => setEditingId(null)} />
        </Modal>
      )}
    </div>
  );
}
