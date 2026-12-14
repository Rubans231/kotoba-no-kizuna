import { useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { resetSchedule } from '../../lib/study/scheduler';
import { INCOMPLETE_TAG, removeCards, saveCards } from '../../lib/studyActions';
import type { CardContent, StudyCard } from '../../core/types/study';
import { DeckSelect } from '../shell/DeckSelect';
import { CardFields } from './CardFields';

interface CardEditorProps {
  card: StudyCard;
  onClose: () => void;
}

/** Edits one card. Changing the text keeps its schedule. */
export function CardEditor({ card, onClose }: CardEditorProps) {
  const [content, setContent] = useState<CardContent>(card);
  const [deckId, setDeckId] = useState(card.deckId);
  const [confirming, setConfirming] = useState(false);

  const save = () => {
    // The schedule as it is now; only the text comes from here.
    const current = useBoundStore.getState().cards[card.id] ?? card;
    const { front, reading, back, notes, mnemonic, tags } = content;
    const complete = back.trim() !== '';
    saveCards([
      {
        ...current,
        deckId,
        front: front.trim(),
        reading: reading.trim(),
        back: back.trim(),
        notes: notes.trim(),
        mnemonic: mnemonic.trim(),
        tags: complete ? tags.filter((tag) => tag !== INCOMPLETE_TAG) : tags,
        updatedAt: new Date().toISOString(),
      },
    ]);
    onClose();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (content.front.trim()) save();
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.currentTarget.requestSubmit();
      }}
    >
      <CardFields value={content} onChange={setContent} autoFocus />
      <label className="form-label">
        Deck
        <DeckSelect value={deckId} onChange={setDeckId} />
      </label>
      <p className="muted" style={{ marginBottom: 16 }}>
        {card.state === 'new'
          ? 'Not seen yet.'
          : `Seen ${card.reps} time${card.reps === 1 ? '' : 's'}, forgotten ${card.lapses}. Next on ${new Date(card.due).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}.`}
      </p>
      <div className="row row--between">
        <div className="row">
          <button className="btn btn--primary" disabled={!content.front.trim()}>
            Save
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
        {confirming ? (
          <div className="row">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeCards([card.id]);
                onClose();
              }}
            >
              Delete for good
            </button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        ) : (
          <div className="row">
            {card.state !== 'new' && (
              <button
                type="button"
                className="btn btn--ghost"
                title="Starts over as a new card"
                onClick={() => {
                  saveCards([resetSchedule(card, new Date())]);
                  onClose();
                }}
              >
                Start over
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={() => setConfirming(true)}>
              Delete...
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
