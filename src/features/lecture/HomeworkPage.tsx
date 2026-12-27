import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCheck, Languages, NotebookPen, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { ASSIGNMENT_KINDS } from '../../core/types/lecture';
import type { Assignment } from '../../core/types/lecture';
import { daysUntil, inOrder, standing } from '../../lib/lecture/parse';
import type { Standing } from '../../lib/lecture/parse';
import { deleteAssignmentNow, gradeAssignment, reopenAssignment, requestAssignment, submitAssignment } from '../../lib/lecture/run';
import { resolvePersona } from '../../lib/personaResolver';
import { today } from '../../lib/today';
import { Said } from './LecturePage';
import { splitTranslation } from '../../lib/lecture/translation';
import { useT } from '../../lib/i18n';
import { useEnglishShown } from './useEnglishShown';
import './lecture.css';

const STANDING: Record<Standing, string> = { open: 'To do', overdue: 'Late', submitted: 'Waiting for a grade', graded: 'Graded' };

function due(a: Assignment, day: string): string {
  const n = daysUntil(a.dueOn, day);
  return n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : n > 1 ? `due in ${n} days` : n === -1 ? 'was due yesterday' : `${-n} days late`;
}

function NewAssignment({ onDone }: { onDone: (first: string) => void }) {
  const subjects = useBoundStore((s) => s.subjects);
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const activeSubjectId = useBoundStore((s) => s.activeSubjectId);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const owned = Object.values(companions);
  const [subjectId, setSubjectId] = useState(activeSubjectId ?? subjects[0]?.id ?? '');
  const [instanceId, setInstanceId] = useState(activeCompanionId && companions[activeCompanionId] ? activeCompanionId : (owned[0]?.instanceId ?? ''));
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await requestAssignment({ subjectId, instanceId, topic, count });
      onDone(made[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  return (
    <section className="panel lecture__new">
      <h3>Ask for homework</h3>
      <label>Subject
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>
      <label>Set by
        <select value={instanceId} onChange={(e) => setInstanceId(e.target.value)}>
          {owned.map((c) => <option key={c.instanceId} value={c.instanceId}>{resolvePersona(c.characterId, proceduralCharacters)?.displayName ?? c.characterId}</option>)}
        </select>
      </label>
      <label>On <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="A topic (or leave it to them)" /></label>
      <label>How many
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[1, 2, 3].map((n) => <option key={n}>{n}</option>)}</select>
      </label>
      {error && <p className="error-text">{error}</p>}
      <button className="btn btn--primary" disabled={busy || !subjectId || !instanceId} onClick={() => void ask()}>{busy ? 'Thinking...' : 'Set it'}</button>
    </section>
  );
}

function Detail({ a }: { a: Assignment }) {
  const language = useBoundStore((s) => s.subjects.find((x) => x.id === a.subjectId)?.language);
  const subjects = useBoundStore((s) => s.subjects);
  const lecture = useBoundStore((s) => s.lectures.find((l) => l.id === a.lectureId));
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const [draft, setDraft] = useState(a.answer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = today();
  const state = standing(a, day);
  const editable = a.status === 'open';

  // Another assignment, or an answer that came back: start from what it holds.
  useEffect(() => {
    setDraft(a.answer);
    setError(null);
  }, [a.id, a.status, a.answer]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  return (
    <article className="panel lecture__detail">
      <header>
        <span className={`lecture__badge lecture__badge--${state}`}>{STANDING[state]}</span>
        <h3>{a.title}</h3>
        <small className="muted">
          {ASSIGNMENT_KINDS[a.kind]} · {subjects.find((s) => s.id === a.subjectId)?.name} · set by {resolvePersona(a.characterId, proceduralCharacters)?.displayName} · {a.status === 'open' ? due(a, day) : `due ${a.dueOn}`}
          {lecture && <> · from <button className="lecture__link" onClick={() => { useBoundStore.getState().setOpenLectureId(lecture.id); useBoundStore.getState().setActiveTab('lecture'); }}>{lecture.title}</button></>}
        </small>
      </header>
      <div className="lecture__instructions"><Said text={a.instructions} language={language} /></div>

      <label className="lecture__answer">Your answer
        <textarea rows={9} value={draft} disabled={!editable || busy} placeholder="Write your answer here..." onChange={(e) => setDraft(e.target.value)} />
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}

      {a.status === 'graded' && (
        <section className="lecture__grade" aria-label="Grade">
          <div className={`lecture__score ${(a.score ?? 0) >= 70 ? 'lecture__score--good' : (a.score ?? 0) >= 50 ? 'lecture__score--ok' : 'lecture__score--low'}`}>{a.score}<small>/100</small></div>
          <div><Said text={a.feedback ?? ''} language={language} /></div>
        </section>
      )}

      <div className="lecture__row-end">
        <button className="btn btn--ghost btn--small" onClick={() => confirm('Delete this homework?') && deleteAssignmentNow(a.id)}><Trash2 size={14} /> Delete</button>
        {a.status === 'submitted' && <button className="btn" disabled={busy} onClick={() => void run(() => gradeAssignment(a.id))}><ClipboardCheck size={14} /> {busy ? 'Grading...' : 'Grade it'}</button>}
        {a.status === 'graded' && <button className="btn" onClick={() => reopenAssignment(a.id)}><RotateCcw size={14} /> Answer again</button>}
        {editable && <button className="btn btn--primary" disabled={busy || !draft.trim()} onClick={() => void run(() => submitAssignment(a.id, draft))}><Check size={14} /> {busy ? 'Handing in...' : a.attempts > 0 ? 'Hand in again' : 'Hand in'}</button>}
      </div>
    </article>
  );
}

export function HomeworkPage() {
  const assignments = useBoundStore((s) => s.assignments);
  const openId = useBoundStore((s) => s.openAssignmentId);
  const setOpenId = useBoundStore((s) => s.setOpenAssignmentId);
  const t = useT();
  const [english, setEnglish] = useEnglishShown();
  const [adding, setAdding] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const day = today();
  const list = useMemo(() => inOrder(assignments, day), [assignments, day]);
  const shown = showDone ? list : list.filter((a) => a.status !== 'graded');
  const open = assignments.find((a) => a.id === openId) ?? shown[0];
  const waiting = assignments.filter((a) => a.status === 'open').length;

  return (
    <div className="lecture homework">
      <header className="lecture__top">
        <h2><NotebookPen size={20} /> Homework</h2>
        {assignments.some((a) => splitTranslation(a.instructions).english || splitTranslation(a.feedback ?? '').english) && <button className="btn btn--ghost btn--small" aria-pressed={english} onClick={() => setEnglish(!english)}><Languages size={14} /> {t('lecture.english')} {english ? t('lecture.on') : t('lecture.off')}</button>}
        <span className="muted">{waiting === 0 ? 'Nothing to do' : `${waiting} to do`}</span>
        <button className="btn btn--primary btn--small" onClick={() => setAdding((a) => !a)}><Plus size={14} /> Ask for homework</button>
      </header>
      {adding && <NewAssignment onDone={(id) => { setOpenId(id); setAdding(false); }} />}
      {assignments.length === 0 && !adding && <p className="muted">No homework yet. It comes at the end of a lecture, or ask for some.</p>}
      {assignments.length > 0 && (
        <div className="homework__cols">
          <nav className="homework__list" aria-label="Homework">
            <label className="muted"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show graded</label>
            {shown.length === 0 && <p className="muted">All graded.</p>}
            <ul>
              {shown.map((a) => {
                const s = standing(a, day);
                return (
                  <li key={a.id}>
                    <button className={`homework__item ${open?.id === a.id ? 'homework__item--on' : ''}`} onClick={() => setOpenId(a.id)}>
                      <strong>{a.title}</strong>
                      <small><span className={`lecture__badge lecture__badge--${s}`}>{STANDING[s]}</span> {a.status === 'graded' ? `${a.score}/100` : a.status === 'open' ? due(a, day) : ''}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          {open ? <Detail key={open.id} a={open} /> : <p className="muted">Pick a homework.</p>}
        </div>
      )}
    </div>
  );
}
