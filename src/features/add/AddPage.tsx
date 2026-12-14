import { useState } from 'react';
import { Check } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { deckPath } from '../../lib/study/decks';
import { findDuplicates, newCard, openDeck, saveCards } from '../../lib/studyActions';
import type { CardContent } from '../../core/types/study';
import { CardFields } from '../browse/CardFields';
import { DeckSelect } from '../shell/DeckSelect';
import { NewDeckModal } from '../shell/NewDeckModal';
import { GenerateCards } from './GenerateCards';
import '../../panels.css';

const EMPTY: CardContent = { front: '', reading: '', back: '', notes: '', mnemonic: '', tags: [] };

function WriteCard({ deckId }: { deckId: string }) {
  const [content, setContent] = useState(EMPTY);
  const [added, setAdded] = useState<string[]>([]);
  // The form starts over with each card, which also puts the cursor back on the front.
  const [round, setRound] = useState(0);
  const duplicate = content.front.trim() ? findDuplicates(content.front, deckId)[0] : undefined;
  const ready = content.front.trim() !== '' && content.back.trim() !== '';

  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        const trimmed = { ...content, front: content.front.trim(), back: content.back.trim(), reading: content.reading.trim() };
        saveCards([newCard(deckId, trimmed)]);
        setAdded((list) => [trimmed.front, ...list].slice(0, 5));
        setContent({ ...EMPTY, tags: content.tags });
        setRound((n) => n + 1);
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }
      }}
    >
      <CardFields key={round} value={content} onChange={setContent} autoFocus />
      {duplicate && (
        <p className="error-text" style={{ marginBottom: 12 }}>
          Already there: {duplicate.front} = {duplicate.back || '(no answer)'}
        </p>
      )}
      <div className="row">
        <button className="btn btn--primary" disabled={!ready}>
          Add card
        </button>
        <span className="muted">
          <kbd>Ctrl</kbd> <kbd>Enter</kbd>
        </span>
      </div>
      {added.length > 0 && (
        <p className="muted row" style={{ marginTop: 12 }} aria-live="polite">
          <Check size={15} /> Added: {added.join(', ')}
        </p>
      )}
    </form>
  );
}

/** New cards: written by hand, or by the model. */
export function AddPage() {
  const decks = useBoundStore((s) => s.decks);
  const openDeckId = useBoundStore((s) => s.openDeckId);
  const subjectDeckId = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId)?.deckId);
  const [chosen, setChosen] = useState<string | null>(null);
  const [mode, setMode] = useState<'write' | 'generate'>('write');
  const [addingDeck, setAddingDeck] = useState(false);

  const deckId = [chosen, openDeckId, subjectDeckId, Object.keys(decks)[0]].find((id) => id && decks[id]) ?? '';

  return (
    <div className="panel panel--narrow">
      <h2>Add cards</h2>
      <div className="row" style={{ margin: '12px 0 16px', flexWrap: 'nowrap' }}>
        <DeckSelect value={deckId} onChange={setChosen} />
        <button className="btn" style={{ flexShrink: 0 }} onClick={() => setAddingDeck(true)}>
          New deck
        </button>
        {deckId && (
          <button className="btn btn--ghost" style={{ flexShrink: 0 }} onClick={() => openDeck(deckId)}>
            Open deck
          </button>
        )}
      </div>
      <div className="segmented" style={{ marginBottom: 16 }}>
        <button aria-pressed={mode === 'write'} onClick={() => setMode('write')}>
          Write
        </button>
        <button aria-pressed={mode === 'generate'} onClick={() => setMode('generate')}>
          Generate
        </button>
      </div>
      {deckId ? (
        mode === 'write' ? (
          <WriteCard key={deckId} deckId={deckId} />
        ) : (
          <GenerateCards key={deckId} deckId={deckId} deckName={deckPath(decks, deckId)} />
        )
      ) : (
        <p className="muted">Create a deck first.</p>
      )}
      {addingDeck && <NewDeckModal onClose={() => setAddingDeck(false)} />}
    </div>
  );
}
