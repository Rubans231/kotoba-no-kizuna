import { useMemo, useState } from 'react';
import { BookOpen, ListPlus, Play, Search, Settings2, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { deckPath, resolveOptions, subtreeIds } from '../../lib/study/decks';
import { deckProgress, summarize, trickyCards } from '../../lib/study/stats';
import { addDays, dayToDate } from '../../lib/study/day';
import { countCards, useTodayCards } from '../../lib/useToday';
import { addExtraNew, browse, deleteDeck, openDeck, saveDeck, startSession } from '../../lib/studyActions';
import { today } from '../../lib/today';
import type { Deck, StudyCard } from '../../core/types/study';
import { DeckSelect } from '../shell/DeckSelect';
import { Modal } from '../shell/Modal';
import { ProgressBar } from '../stats/ProgressBar';
import { OptionsForm } from './OptionsForm';
import '../../panels.css';
import './study.css';

function CustomStudy({ deck, cards, onClose }: { deck: Deck; cards: StudyCard[]; onClose: () => void }) {
  const reviews = useBoundStore((s) => s.reviews);
  const [extra, setExtra] = useState(10);
  const unseen = cards.filter((c) => c.state === 'new' && !c.suspended).length;
  const active = cards.filter((c) => !c.suspended && c.state !== 'new');
  const ids = new Set(active.map((c) => c.id));
  const day = today();
  const forgotten = [...new Set(reviews.filter((r) => r.day >= addDays(day, -1) && r.rating === 1 && ids.has(r.cardId)).map((r) => r.cardId))];
  const tricky = trickyCards(cards, 30).map((c) => c.id);
  const soonest = [...active].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 30).map((c) => c.id);

  const practice = (title: string, hint: string, cardIds: string[]) => (
    <button className="choice" disabled={cardIds.length === 0} onClick={() => startSession({ kind: 'practice', title, cardIds })}>
      <strong>
        {title} <span className="muted">{cardIds.length}</span>
      </strong>
      <small>{hint}</small>
    </button>
  );

  return (
    <Modal label="Custom study" onClose={onClose} small>
      <h2>Custom study</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        Extra practice. It counts for your streak, but doesn't change when cards are due.
      </p>
      {practice('Recently forgotten', 'What you got wrong today or yesterday.', forgotten)}
      {practice('Tricky cards', 'The ones you find hardest.', tricky)}
      {practice('Before an exam', 'A look at the cards that are due soonest.', soonest)}
      <h3 style={{ margin: '20px 0 8px' }}>More new cards today</h3>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="field" type="number" min={1} max={999} value={extra} aria-label="How many" onChange={(e) => setExtra(Number(e.target.value))} />
        <button
          className="btn"
          disabled={unseen === 0 || extra < 1}
          onClick={() => {
            addExtraNew(deck.id, Math.round(extra));
            onClose();
          }}
        >
          Add
        </button>
      </div>
      <p className="muted" style={{ marginTop: 6 }}>
        {unseen} not seen yet. They come back as reviews tomorrow and after.
      </p>
    </Modal>
  );
}

function DeckOptions({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const decks = useBoundStore((s) => s.decks);
  const defaults = useBoundStore((s) => s.settings.study);
  const [confirming, setConfirming] = useState(false);
  const cardCount = useBoundStore((s) => {
    const ids = subtreeIds(s.decks, deck.id);
    return Object.values(s.cards).filter((card) => ids.has(card.deckId)).length;
  });

  return (
    <Modal label={`Options for ${deck.name}`} onClose={onClose}>
      <div className="row row--between" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{deck.name}</h2>
        <button className="btn" onClick={onClose}>
          Done
        </button>
      </div>
      <section className="card">
        <h3>Deck</h3>
        <label className="form-label">
          Name
          <input
            className="field"
            defaultValue={deck.name}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name) saveDeck({ ...deck, name });
              else e.target.value = deck.name;
            }}
          />
        </label>
        <label className="form-label">
          Description
          <textarea className="field" rows={2} defaultValue={deck.description} onBlur={(e) => saveDeck({ ...deck, description: e.target.value.trim() })} />
        </label>
        <label className="form-label">
          Inside
          <DeckSelect
            value={deck.parentId ?? ''}
            none="Nothing (its own topic)"
            exclude={subtreeIds(decks, deck.id)}
            onChange={(parentId) => saveDeck({ ...deck, parentId: parentId || null })}
          />
        </label>
      </section>
      <p className="muted" style={{ marginBottom: 12 }}>
        Leave an option empty to use the one from {deck.parentId ? 'the deck above' : 'Settings'}. Changes are saved as you make them.
      </p>
      <OptionsForm
        inherited={resolveOptions(decks, deck.parentId, defaults)}
        values={deck.options}
        onChange={(options) => saveDeck({ ...deck, options })}
        canInherit
      />
      {confirming ? (
        <div className="row">
          <button className="btn btn--danger" onClick={() => deleteDeck(deck.id)}>
            Delete {cardCount} card{cardCount === 1 ? '' : 's'} for good
          </button>
          <button className="btn" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </div>
      ) : (
        <button className="btn btn--danger" onClick={() => setConfirming(true)}>
          Delete deck...
        </button>
      )}
    </Modal>
  );
}

/** One deck: what is left today, how far along it is, and ways to study it. */
export function DeckPage({ deck }: { deck: Deck }) {
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const reviews = useBoundStore((s) => s.reviews);
  const defaults = useBoundStore((s) => s.settings.study);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const { byDeck } = useTodayCards();
  const [dialog, setDialog] = useState<'options' | 'custom' | null>(null);

  const mine = useMemo(() => {
    const ids = subtreeIds(decks, deck.id);
    return { ids, cards: Object.values(cards).filter((card) => ids.has(card.deckId)) };
  }, [decks, cards, deck.id]);
  const progress = deckProgress(mine.cards);
  const month = useMemo(() => {
    const from = addDays(today(), -29);
    return summarize(reviews.filter((r) => r.day >= from && mine.ids.has(r.deckId)));
  }, [reviews, mine]);

  const left = byDeck[deck.id];
  const due = countCards(left);
  const { newPerDay } = resolveOptions(decks, deck.id, defaults);
  const unseen = mine.cards.filter((card) => card.state === 'new' && !card.suspended).length;
  const daysLeft = newPerDay > 0 ? Math.ceil(unseen / newPerDay) : null;
  const path = deckPath(decks, deck.id);
  const percent = progress.total ? Math.round((progress.learned / progress.total) * 100) : 0;

  return (
    <div className="panel panel--deck">
      {deck.parentId && (
        <button className="btn btn--ghost btn--small" onClick={() => openDeck(deck.parentId)}>
          ‹ {deckPath(decks, deck.parentId)}
        </button>
      )}
      <h2 className="deck-title">{deck.name}</h2>
      {deck.description && <p className="muted deck-description">{deck.description}</p>}

      <section className="card">
        {(
          [
            ['New', 'new', left?.fresh.length],
            ['Learning', 'learning', left?.learning.length],
            ['To review', 'review', left?.review.length],
          ] as const
        ).map(([label, kind, count]) => (
          <div key={kind} className="deck-count">
            {label}
            <span className={`pill pill--large pill--${kind}`}>{count ?? 0}</span>
          </div>
        ))}

        <div className="row row--between" style={{ margin: '18px 0 8px' }}>
          <strong style={{ fontWeight: 500 }}>Deck progress</strong>
          <span style={{ color: 'var(--accent)' }}>{percent}%</span>
        </div>
        <ProgressBar progress={progress} />
        <div className="row row--between muted" style={{ marginTop: 8 }}>
          <span>
            {progress.learned} of {progress.total} learned
          </span>
          {daysLeft !== null && daysLeft > 0 && (
            <span>
              all seen in {daysLeft} day{daysLeft === 1 ? '' : 's'} ·{' '}
              {dayToDate(addDays(today(), daysLeft - 1)).toLocaleDateString('en', { day: 'numeric', month: 'short' })}
            </span>
          )}
        </div>
        <details className="muted" style={{ marginTop: 12 }}>
          <summary>Last 30 days</summary>
          <p style={{ marginTop: 6 }}>
            {month.cards} cards in {Math.round(month.minutes)} minutes.{' '}
            {month.retention !== null && `You remembered ${Math.round(month.retention * 100)}% of reviews.`}
            {progress.suspended > 0 && ` ${progress.suspended} suspended.`}
          </p>
        </details>
      </section>

      <button className="btn btn--primary deck-study" disabled={due === 0} onClick={() => startSession({ kind: 'due', deckId: deck.id })}>
        <Play size={17} fill="currentColor" /> {due > 0 ? 'Study now' : progress.total ? 'Done for today' : 'No cards yet'}
      </button>
      <div className="deck-actions">
        <button className="btn" onClick={() => setDialog('options')}>
          <Settings2 size={15} /> Options
        </button>
        <button className="btn" disabled={progress.total === 0} onClick={() => setDialog('custom')}>
          <SlidersHorizontal size={15} /> Custom study
        </button>
        <button className="btn" onClick={() => browse(`deck:"${path.toLowerCase()}"`)}>
          <Search size={15} /> Browse
        </button>
        <button className="btn" onClick={() => setActiveTab('add')}>
          <ListPlus size={15} /> Add cards
        </button>
      </div>
      {progress.total === 0 && (
        <p className="muted row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <Sparkles size={15} /> Under Add, the model can write cards from your notes or about a topic.
        </p>
      )}
      {deck.id === 'deck_japanese' && (
        <p className="muted row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <BookOpen size={15} /> Words your companions teach you in chat are added here.
        </p>
      )}

      {dialog === 'options' && <DeckOptions deck={deck} onClose={() => setDialog(null)} />}
      {dialog === 'custom' && <CustomStudy deck={deck} cards={mine.cards} onClose={() => setDialog(null)} />}
    </div>
  );
}
