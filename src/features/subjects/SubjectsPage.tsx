import { useMemo, useState } from 'react';
import { GraduationCap, MessageCircle, Play, Plus } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { LANGUAGE_NAMES } from '../../core/types/subject';
import type { Subject } from '../../core/types/subject';
import { describeSlot, scheduledSubject } from '../../lib/schedule';
import { chooseSubject, createSubject, openSubject, removeSubject, saveSubject } from '../../lib/subjectActions';
import { openDeck, startSession } from '../../lib/studyActions';
import { subtreeIds } from '../../lib/study/decks';
import { deckProgress } from '../../lib/study/stats';
import { countCards, useTodayCards } from '../../lib/useToday';
import { useNow } from '../../lib/useNow';
import { ProgressBar } from '../stats/ProgressBar';
import { Materials } from './Materials';
import { ScheduleEditor } from './ScheduleEditor';
import '../../panels.css';
import '../home/home.css';
import '../study/study.css';
import './subjects.css';

function SubjectDetails({ subject }: { subject: Subject }) {
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const isOnly = useBoundStore((s) => s.subjects.length === 1);
  const isActive = useBoundStore((s) => s.activeSubjectId === subject.id);
  const deckName = useBoundStore((s) => s.decks[subject.deckId]?.name);
  const { byDeck } = useTodayCards();
  const [confirming, setConfirming] = useState(false);
  const due = countCards(byDeck[subject.deckId]);
  const save = (patch: Partial<Subject>) => saveSubject({ ...subject, ...patch });

  return (
    <div className="panel panel--narrow">
      <button className="btn btn--ghost btn--small" onClick={() => openSubject(null)}>
        ‹ All subjects
      </button>
      <div className="row row--between" style={{ margin: '8px 0 16px' }}>
        <h2 style={{ margin: 0 }}>{subject.name}</h2>
        <div className="row">
          <button
            className="btn btn--primary"
            onClick={() => {
              if (!isActive) chooseSubject(subject.id);
              setActiveTab('chat');
            }}
          >
            <MessageCircle size={15} /> Chat
          </button>
          <button className="btn" disabled={due === 0} onClick={() => startSession({ kind: 'due', deckId: subject.deckId })}>
            <Play size={15} /> {due > 0 ? `Study ${due}` : 'Nothing due'}
          </button>
          {deckName && (
            <button className="btn btn--ghost" onClick={() => openDeck(subject.deckId)}>
              Deck
            </button>
          )}
        </div>
      </div>

      <section className="card">
        <h3>Plan</h3>
        <label className="form-label">
          Name
          <input className="field" defaultValue={subject.name} onBlur={(e) => e.target.value.trim() && save({ name: e.target.value.trim() })} />
        </label>
        <label className="form-label">
          Goal, and what to stick to
          <textarea
            className="field"
            rows={2}
            defaultValue={subject.description}
            placeholder="e.g. Pass the physics GRE in April. Use the same notation as my notes."
            onBlur={(e) => save({ description: e.target.value.trim() })}
          />
        </label>
        <label className="form-label">
          Your level
          <input className="field" defaultValue={subject.level} placeholder="beginner" onBlur={(e) => save({ level: e.target.value.trim() })} />
        </label>
        <label className="form-label">
          Topics, one per line, in order
          <textarea
            className="field"
            rows={Math.max(3, subject.topics.length)}
            defaultValue={subject.topics.join('\n')}
            onBlur={(e) => save({ topics: e.target.value.split('\n').map((line) => line.trim()).filter(Boolean) })}
          />
        </label>
        <label className="form-label">
          Is it a foreign language?
          <select className="field" value={subject.language} onChange={(e) => save({ language: e.target.value })}>
            <option value="">No</option>
            {Object.entries(LANGUAGE_NAMES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">Then companions speak it with you. Furigana and word colours are available for Japanese.</p>
      </section>

      <section className="card">
        <h3>Times</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          The app turns to this subject at these times. You can always pick another one; that lasts until the next change.
        </p>
        <ScheduleEditor slots={subject.schedule} onChange={(schedule) => save({ schedule })} />
      </section>

      <Materials subject={subject} />

      {!isOnly &&
        (confirming ? (
          <div className="row">
            <button className="btn btn--danger" onClick={() => removeSubject(subject, { withDeck: true })}>
              Delete with its cards
            </button>
            <button className="btn btn--danger" onClick={() => removeSubject(subject, { withDeck: false })}>
              Delete, keep the deck
            </button>
            <button className="btn" onClick={() => setConfirming(false)}>
              Keep
            </button>
            <span className="muted">Its chats and material are deleted either way.</span>
          </div>
        ) : (
          <button className="btn btn--danger" onClick={() => setConfirming(true)}>
            Delete subject...
          </button>
        ))}
    </div>
  );
}

/** Everything the player learns, and when. */
export function SubjectsPage() {
  const subjects = useBoundStore((s) => s.subjects);
  const materials = useBoundStore((s) => s.materials);
  const open = useBoundStore((s) => s.subjects.find((x) => x.id === s.openSubjectId));
  const activeId = useBoundStore((s) => s.activeSubjectId);
  const decks = useBoundStore((s) => s.decks);
  const cards = useBoundStore((s) => s.cards);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const [name, setName] = useState('');
  const scheduled = scheduledSubject(subjects, new Date(useNow(60_000)));
  const progress = useMemo(() => {
    const all = Object.values(cards);
    return new Map(
      subjects.map((subject) => {
        const ids = subtreeIds(decks, subject.deckId);
        return [subject.id, deckProgress(all.filter((card) => ids.has(card.deckId)))];
      }),
    );
  }, [subjects, decks, cards]);

  if (open) return <SubjectDetails key={open.id} subject={open} />;
  return (
    <div className="panel">
      <h2>Subjects</h2>
      <p className="muted" style={{ marginBottom: 16 }}>
        Each subject has its own deck, material and times, and its own chat with every companion.
      </p>
      <div className="topic-cards">
        {subjects.map((subject) => {
          const p = progress.get(subject.id);
          const count = materials.filter((m) => m.subjectId === subject.id).length;
          return (
            <button key={subject.id} className="card topic-card" onClick={() => openSubject(subject.id)}>
              <span className="row row--between">
                <strong>{subject.name}</strong>
                {subject.id === activeId && <span className="pill pill--review">active</span>}
              </span>
              {p && <ProgressBar progress={p} />}
              <span className="muted">
                {p?.learned} of {p?.total} learned · {count} material{count === 1 ? '' : 's'}
              </span>
              <span className="muted">
                {subject.schedule.length > 0 ? subject.schedule.map(describeSlot).join(', ') : 'No fixed time'}
                {subject.id === scheduled && ' · now'}
              </span>
            </button>
          );
        })}
      </div>
      <section className="card">
        <h3>Something new</h3>
        <div className="row row--between">
          <button className="btn btn--primary" onClick={() => setActiveTab('headmaster')}>
            <GraduationCap size={16} /> Plan it with the headmaster
          </button>
          <form
            className="row"
            style={{ flexWrap: 'nowrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              openSubject(createSubject({ name: name.trim() }).id);
              setName('');
            }}
          >
            <input className="field" value={name} placeholder="or name it yourself" aria-label="Name of the new subject" onChange={(e) => setName(e.target.value)} />
            <button className="btn" disabled={!name.trim()} style={{ flexShrink: 0 }}>
              <Plus size={15} /> Create
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
