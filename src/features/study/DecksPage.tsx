import { useMemo, useState } from 'react';
import { ChevronRight, Play, Plus, Search, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { childrenOf, subtreeIds } from '../../lib/study/decks';
import { tagCounts, visibleDecks } from '../../lib/study/deckList';
import { deckProgress } from '../../lib/study/stats';
import { openDeck, startSession } from '../../lib/studyActions';
import { countCards, useTodayCards } from '../../lib/useToday';
import type { Deck } from '../../core/types/study';
import { DeckCounts } from '../shell/DeckTree';
import { NewDeckModal } from '../shell/NewDeckModal';
import { ProgressBar } from '../stats/ProgressBar';
import { DeckPage } from './DeckPage';
import './decks.css';
import '../../panels.css';

const SHOWN_TAGS = 4;

function Tags({ tags, active, onPick, all = false }: { tags: { tag: string; count: number }[]; active: string | null; onPick: (tag: string | null) => void; all?: boolean }) {
  const shown = all ? tags : tags.slice(0, SHOWN_TAGS);
  return (
    <span className="decks__tags">
      {shown.map(({ tag, count }) => (
        <button key={tag} className={`tag ${active === tag ? 'tag--on' : ''}`} aria-pressed={active === tag} onClick={(e) => { e.stopPropagation(); onPick(active === tag ? null : tag); }}>
          {tag} <small>{count}</small>
        </button>
      ))}
      {!all && tags.length > SHOWN_TAGS && <span className="muted">+{tags.length - SHOWN_TAGS}</span>}
    </span>
  );
}

/** One deck, with a dropdown for its description, all its tags and its subdecks. */
function DeckRow({ deck, visible, open, toggle, tag, onTag }: { deck: Deck; visible: Set<string> | null; open: ReadonlySet<string>; toggle: (id: string) => void; tag: string | null; onTag: (tag: string | null) => void }) {
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const { byDeck } = useTodayCards();
  const mine = useMemo(() => {
    const ids = subtreeIds(decks, deck.id);
    return Object.values(cards).filter((card) => ids.has(card.deckId));
  }, [decks, cards, deck.id]);
  const progress = deckProgress(mine);
  const tags = useMemo(() => tagCounts(mine), [mine]);
  const children = childrenOf(decks, deck.id).filter((child) => !visible || visible.has(child.id));
  const isOpen = open.has(deck.id) || (visible !== null && children.length > 0);
  const due = countCards(byDeck[deck.id]);

  return (
    <li className="decks__item">
      <div className="decks__row">
        <button className="decks__toggle" aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} details of ${deck.name}`} onClick={() => toggle(deck.id)}>
          <ChevronRight size={16} className={`chevron ${isOpen ? 'chevron--open' : ''}`} />
        </button>
        <button className="decks__name" onClick={() => openDeck(deck.id)}>
          <strong>{deck.name}</strong>
          <span className="muted">{mine.length} card{mine.length === 1 ? '' : 's'}{children.length > 0 ? `, ${children.length} subdeck${children.length === 1 ? '' : 's'}` : ''}</span>
        </button>
        <Tags tags={tags} active={tag} onPick={onTag} />
        <span className="decks__progress"><ProgressBar progress={progress} /></span>
        <DeckCounts cards={byDeck[deck.id]} />
        <button className="btn btn--small" disabled={due === 0} title={due === 0 ? 'Nothing due in it' : 'Study what is due'} onClick={() => startSession({ kind: 'due', deckId: deck.id })}>
          <Play size={12} /> Study
        </button>
      </div>
      {isOpen && (
        <div className="decks__more">
          {deck.description && <p>{deck.description}</p>}
          <p className="muted">
            {progress.learned} of {progress.total} learned
            {tags.length === 0 ? '. No tags yet.' : '. Tags:'}
          </p>
          {tags.length > 0 && <Tags tags={tags} active={tag} onPick={onTag} all />}
          <div className="row">
            <button className="btn btn--small" onClick={() => openDeck(deck.id)}>Open the deck</button>
          </div>
          {children.length > 0 && (
            <ul className="decks__list decks__list--inner">
              {children.map((child) => (
                <DeckRow key={child.id} deck={child} visible={visible} open={open} toggle={toggle} tag={tag} onTag={onTag} />
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/** Every deck, as a tree you can open: search it, filter it by tag, and start studying from it. */
export function DecksPage() {
  const openDeckId = useBoundStore((s) => s.openDeckId);
  const deck = useBoundStore((s) => s.decks[s.openDeckId ?? '']);
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const all = useMemo(() => Object.values(cards), [cards]);
  const tags = useMemo(() => tagCounts(all), [all]);
  const visible = useMemo(() => visibleDecks(decks, all, query, tag), [decks, all, query, tag]);

  if (openDeckId && deck) return <DeckPage key={deck.id} deck={deck} />;

  const roots = childrenOf(decks, null).filter((root) => !visible || visible.has(root.id));
  const toggle = (id: string) =>
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="panel decks">
      <div className="row row--between">
        <h2>Decks</h2>
        <button className="btn btn--small btn--primary" onClick={() => setAdding(true)}>
          <Plus size={14} /> New deck
        </button>
      </div>
      <div className="decks__find">
        <Search size={15} aria-hidden />
        <input className="field" value={query} placeholder="Find a deck by name or description" aria-label="Find a deck" onChange={(e) => setQuery(e.target.value)} />
        {(query || tag) && (
          <button className="btn btn--ghost btn--small" onClick={() => { setQuery(''); setTag(null); }}>
            <X size={13} /> Clear
          </button>
        )}
      </div>
      {tags.length > 0 && (
        <div className="decks__filter">
          <span className="muted">Tags</span>
          <Tags tags={tags.slice(0, 24)} active={tag} onPick={setTag} all />
        </div>
      )}
      {roots.length === 0 ? (
        <p className="muted">{Object.keys(decks).length === 0 ? 'No decks yet. Make one with New deck.' : 'No deck matches.'}</p>
      ) : (
        <ul className="decks__list">
          {roots.map((root) => (
            <DeckRow key={root.id} deck={root} visible={visible} open={open} toggle={toggle} tag={tag} onTag={setTag} />
          ))}
        </ul>
      )}
      {adding && <NewDeckModal onClose={() => setAdding(false)} />}
    </div>
  );
}
