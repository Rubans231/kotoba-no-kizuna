import { useState } from 'react';
import { createDeck, openDeck } from '../../lib/studyActions';
import { DeckSelect } from './DeckSelect';
import { Modal } from './Modal';

export function NewDeckModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  return (
    <Modal label="New deck" onClose={onClose} small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          openDeck(createDeck(name, parentId || null).id);
          onClose();
        }}
      >
        <h2>New deck</h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          One deck per topic. Put parts of a topic in subdecks, so that you can study them together or apart.
        </p>
        <label className="form-label">
          Name
          <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bayesian statistics" />
        </label>
        <label className="form-label">
          Inside
          <DeckSelect value={parentId} onChange={setParentId} none="Nothing (its own topic)" />
        </label>
        <div className="row">
          <button className="btn btn--primary" disabled={!name.trim()}>
            Create
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
