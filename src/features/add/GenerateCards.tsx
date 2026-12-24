import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { MATERIAL_TYPES, readMaterialFile } from '../../lib/readFile';
import { generateCards } from '../../lib/cardGenerator';
import { subtreeIds } from '../../lib/study/decks';
import { newCard, saveCards } from '../../lib/studyActions';
import type { CardContent } from '../../core/types/study';
import '../../panels.css';

interface Draft {
  content: CardContent;
  keep: boolean;
}

/** Has the local model write cards from the player's material, or about a topic. Nothing is added unchecked. */
export function GenerateCards({ deckId, deckName }: { deckId: string; deckName: string }) {
  const [topic, setTopic] = useState(deckName);
  const [material, setMaterial] = useState('');
  const [count, setCount] = useState(15);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const saved = useBoundStore(useShallow((s) => {
    const subject = s.subjects.find((x) => subtreeIds(s.decks, x.deckId).has(deckId));
    return s.materials.filter((m) => m.subjectId === subject?.id);
  }));

  const kept = drafts.filter((draft) => draft.keep && draft.content.front.trim() && draft.content.back.trim());
  const edit = (index: number, patch: Partial<CardContent>) =>
    setDrafts((list) => list.map((d, i) => (i === index ? { ...d, content: { ...d.content, ...patch } } : d)));

  const generate = async () => {
    const { decks, cards } = useBoundStore.getState();
    const ids = subtreeIds(decks, deckId);
    setMessage(null);
    setDrafts([]);
    setProgress('Writing cards...');
    try {
      const result = await generateCards(
        {
          topic: topic.trim() || deckName,
          material,
          count,
          existingFronts: Object.values(cards).filter((card) => ids.has(card.deckId)).map((card) => card.front),
        },
        (soFar, done, total) => {
          setDrafts(soFar.map((content) => ({ content, keep: true })));
          if (done < total) setProgress(`Writing cards: part ${done + 1} of ${total}...`);
        },
      );
      if (result.length === 0) setMessage({ text: 'The model had nothing new to add.', error: false });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setProgress(null);
    }
  };

  return (
    <>
      <section className="card">
        <p className="muted" style={{ marginBottom: 16 }}>
          Your local model writes the cards, so nothing leaves this computer. Paste your notes, a chapter or an article to stay
          with what it says. Without material, it uses what it knows, which can be wrong: check each card.
        </p>
        <label className="form-label">
          Topic
          <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Bayes' theorem, basic te-form verbs" />
        </label>
        <label className="form-label">
          Material (optional)
          <textarea className="field" rows={7} value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="Paste text here" />
        </label>
        <div className="row" style={{ marginBottom: 16 }}>
          <label className="btn btn--small">
            Open a file (PDF, text)
            <input
              type="file"
              accept={MATERIAL_TYPES}
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  setMaterial(await readMaterialFile(file));
                } catch (err) {
                  setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
                }
              }}
            />
          </label>
          {saved.length > 0 && (
            <select
              className="field"
              style={{ width: 220 }}
              value=""
              aria-label="Use saved material"
              onChange={(e) => setMaterial(saved.find((m) => m.id === e.target.value)?.text ?? material)}
            >
              <option value="">Use saved material...</option>
              {saved.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
          <label className="row muted">
            Up to
            <input
              className="field"
              style={{ width: 76 }}
              type="number"
              min={1}
              max={200}
              value={count}
              onChange={(e) => setCount(Math.min(200, Math.max(1, Number(e.target.value))))}
            />
            cards
          </label>
        </div>
        <button className="btn btn--primary" disabled={progress !== null || !(topic.trim() || material.trim())} onClick={() => void generate()}>
          <Sparkles size={15} /> {progress ?? 'Generate'}
        </button>
        {message && (
          <p className={message.error ? 'error-text' : 'muted'} style={{ marginTop: 12 }}>
            {message.text}
          </p>
        )}
      </section>

      {drafts.length > 0 && (
        <section className="card">
          <h3>Check the cards</h3>
          {drafts.map(({ content, keep }, i) => (
            <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', marginBottom: 8, opacity: keep ? 1 : 0.5 }}>
              <input
                type="checkbox"
                style={{ marginTop: 12 }}
                checked={keep}
                aria-label={`Keep ${content.front}`}
                onChange={() => setDrafts((list) => list.map((d, j) => (j === i ? { ...d, keep: !d.keep } : d)))}
              />
              <textarea className="field" rows={2} value={content.front} aria-label="Front" onChange={(e) => edit(i, { front: e.target.value })} />
              <textarea className="field" rows={2} value={content.back} aria-label="Back" onChange={(e) => edit(i, { back: e.target.value })} />
            </div>
          ))}
          <div className="row" style={{ marginTop: 16 }}>
            <button
              className="btn btn--primary"
              disabled={kept.length === 0 || progress !== null}
              onClick={() => {
                saveCards(kept.map(({ content }) => newCard(deckId, { ...content, front: content.front.trim(), back: content.back.trim() })));
                setDrafts([]);
                setMessage({ text: `Added ${kept.length} card${kept.length === 1 ? '' : 's'} to ${deckName}.`, error: false });
              }}
            >
              Add {kept.length} card{kept.length === 1 ? '' : 's'}
            </button>
            <button className="btn" onClick={() => setDrafts([])}>
              Discard
            </button>
          </div>
        </section>
      )}
    </>
  );
}
