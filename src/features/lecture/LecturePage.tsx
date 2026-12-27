import { LearnText } from '../words/LearnText';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Hand, Languages, NotebookPen, Play, Presentation, Send, Trash2, Volume2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { HandKind, Lecture, LectureTurn } from '../../core/types/lecture';
import { LENGTHS } from '../../lib/lecture/parse';
import type { LectureLength } from '../../lib/lecture/parse';
import { askForHomework, continueLecture, deleteLectureNow, raiseHand, startLecture } from '../../lib/lecture/run';
import { resolvePersona, usePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { stopSpeaking } from '../../lib/voice/player';
import { speakText, toggleSpeech } from '../../lib/voice/voices';
import { splitTranslation } from '../../lib/lecture/translation';
import { useT } from '../../lib/i18n';
import { useEnglishShown } from './useEnglishShown';
import './lecture.css';

const LENGTH_LABEL: Record<LectureLength, string> = { short: 'Short (3 parts)', normal: 'Normal (5)', long: 'Long (8)' };

/** Who teaches, small. */
function Teacher({ characterId, size = 44 }: { characterId: string; size?: number }) {
  const persona = usePersona(characterId);
  const art = useCompanionArt(characterId);
  const face = art.avatar ?? art.sprite;
  return (
    <span className="lecture__teacher" style={{ width: size, height: size }} title={persona?.displayName}>
      {face ? <img src={face} alt="" draggable={false} /> : <span aria-hidden>🎓</span>}
    </span>
  );
}

function NewLecture() {
  const t = useT();
  const subjects = useBoundStore((s) => s.subjects);
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const activeSubjectId = useBoundStore((s) => s.activeSubjectId);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const [subjectId, setSubjectId] = useState(activeSubjectId ?? subjects[0]?.id ?? '');
  const owned = Object.values(companions);
  const [instanceId, setInstanceId] = useState(activeCompanionId && companions[activeCompanionId] ? activeCompanionId : (owned[0]?.instanceId ?? ''));
  const [topic, setTopic] = useState('');
  const [length, setLength] = useState<LectureLength>('normal');
  const [error, setError] = useState<string | null>(null);
  const subject = subjects.find((s) => s.id === subjectId);

  const start = () => {
    setError(null);
    try {
      startLecture({ subjectId, instanceId, topic: topic || subject?.topics[0] || subject?.name || '', length });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="panel lecture__new">
      <h3><Presentation size={18} /> {t('lecture.new')}</h3>
      <p className="muted">{t('lecture.new.hint')}</p>
      <label>{t('lecture.subject')}
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label>{t('lecture.teacher')}
        <select value={instanceId} onChange={(e) => setInstanceId(e.target.value)}>
          {owned.map((c) => <option key={c.instanceId} value={c.instanceId}>{resolvePersona(c.characterId, proceduralCharacters)?.displayName ?? c.characterId}</option>)}
        </select>
      </label>
      <label>{t('lecture.topic')}
        <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={subject?.topics[0] ? `e.g. ${subject.topics[0]}` : t('lecture.topic.ph')} onKeyDown={(e) => e.key === 'Enter' && start()} />
      </label>
      <div className="lecture__lengths" role="radiogroup" aria-label="Length">
        {(Object.keys(LENGTHS) as LectureLength[]).map((l) => (
          <button key={l} role="radio" aria-checked={length === l} className={`btn btn--small ${length === l ? 'btn--primary' : ''}`} onClick={() => setLength(l)}>{LENGTH_LABEL[l]}</button>
        ))}
      </div>
      {error && <p className="error-text">{error}</p>}
      <button className="btn btn--primary" disabled={!subjectId || !instanceId} onClick={start}><Play size={14} /> {t('lecture.start')}</button>
    </section>
  );
}

function PastLectures() {
  const t = useT();
  const lectures = useBoundStore((s) => s.lectures);
  const subjects = useBoundStore((s) => s.subjects);
  const setOpen = useBoundStore((s) => s.setOpenLectureId);
  if (lectures.length === 0) return null;
  return (
    <section className="panel">
      <h3>{t('lecture.yours')}</h3>
      <ul className="lecture__list">
        {lectures.map((l) => (
          <li key={l.id}>
            <button className="lecture__row" onClick={() => setOpen(l.id)}>
              <Teacher characterId={l.characterId} size={34} />
              <span>
                <strong>{l.title || l.topic}</strong>
                <small className="muted">{subjects.find((s) => s.id === l.subjectId)?.name} · {l.status === 'done' ? 'finished' : l.status === 'planning' ? 'being prepared' : `part ${Math.min(l.position, l.sections.length)} of ${l.sections.length}`} · {new Date(l.createdAt).toLocaleDateString()}</small>
              </span>
            </button>
            <button className="btn btn--ghost btn--small" aria-label={`Delete ${l.title}`} onClick={() => confirm(`Delete "${l.title}", what was said in it and its homework?`) && deleteLectureNow(l.id)}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What was said, with its English underneath when the player wants it. */
export function Said({ text, language }: { text: string; language?: string }) {
  const [shown] = useEnglishShown();
  const { main, english } = splitTranslation(text);
  return (
    <>
      <p>
        <LearnText text={main} language={language} />
      </p>
      {english && shown && <p className="lecture__english" aria-label="English">{english}</p>}
    </>
  );
}

function Bubble({ turn, lecture }: { turn: LectureTurn; lecture: Lecture }) {
  const t = useT();
  const speaking = useBoundStore((s) => s.speaking?.id === turn.id);
  const persona = usePersona(lecture.characterId);
  const language = useBoundStore((s) => s.subjects.find((x) => x.id === lecture.subjectId)?.language);
  const mine = turn.who === 'student';
  return (
    <div className={`lecture__turn lecture__turn--${turn.who} lecture__turn--${turn.kind}`}>
      {!mine && <Teacher characterId={lecture.characterId} size={36} />}
      <div className="lecture__bubble">
        <header>
          <strong>{mine ? 'You' : persona?.displayName}</strong>
          {turn.kind === 'hand' && <span className="lecture__tag"><Hand size={11} /> hand raised</span>}
          {turn.kind === 'answer' && <span className="lecture__tag">answer</span>}
          {turn.kind === 'recap' && <span className="lecture__tag">recap</span>}
          {turn.kind === 'homework' && <span className="lecture__tag"><NotebookPen size={11} /> homework</span>}
          {turn.kind === 'lecture' && turn.section >= 0 && <span className="lecture__tag">part {turn.section + 1}: {lecture.sections[turn.section]?.title}</span>}
          {!mine && (
            <button className={`lecture__speak ${speaking ? 'lecture__speak--on' : ''}`} aria-label={t('lecture.read')} onClick={() => toggleSpeech(turn.id, () => speakText(turn.id, splitTranslation(turn.text).main, lecture.characterId, lecture.subjectId))}><Volume2 size={14} /></button>
          )}
        </header>
        <Said text={turn.text} language={language} />
        {turn.kind === 'homework' && <button className="btn btn--small" onClick={() => useBoundStore.getState().setActiveTab('homework')}>{t('lecture.openHomework')}</button>}
      </div>
    </div>
  );
}

const EMPTY: LectureTurn[] = [];

function Room({ lecture }: { lecture: Lecture }) {
  const turns = useBoundStore((s) => s.lectureTurns[lecture.id] ?? EMPTY);
  const activity = useBoundStore((s) => s.lectureActivity[lecture.id]);
  const setOpen = useBoundStore((s) => s.setOpenLectureId);
  const persona = usePersona(lecture.characterId);
  const t = useT();
  const [english, setEnglish] = useEnglishShown();
  const hasEnglish = turns.some((t) => splitTranslation(t.text).english);
  const [hand, setHand] = useState(false);
  const [kind, setKind] = useState<HandKind>('question');
  const [said, setSaid] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = (activity?.pending ?? 0) > 0;
  const finished = lecture.status === 'done';
  const planning = lecture.status === 'planning';
  const next = lecture.sections[lecture.position];

  // The newest thing said comes into view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns.length, busy]);
  useEffect(() => {
    if (hand) box.current?.focus();
  }, [hand]);

  // H raises a hand, unless a field has the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
      e.preventDefault();
      setHand(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const send = () => {
    if (!said.trim()) return;
    void raiseHand(lecture.id, said, kind);
    setSaid('');
    setHand(false);
  };

  const label = planning ? t('lecture.preparing') : lecture.position === 0 ? t('lecture.begin', { title: next?.title ?? '' }) : next ? t('lecture.nextPart', { title: next.title }) : t('lecture.wrap');
  const progress = useMemo(() => `${Math.min(lecture.position, lecture.sections.length)} / ${lecture.sections.length}`, [lecture.position, lecture.sections.length]);

  return (
    <div className="lecture__room">
      <header className="lecture__head">
        <button className="btn btn--ghost btn--small" onClick={() => setOpen(null)}><ArrowLeft size={14} /> {t('lecture.back')}</button>
        <Teacher characterId={lecture.characterId} />
        <div>
          <h2>{lecture.title}</h2>
          <small className="muted">Taught by {persona?.displayName} · {finished ? 'finished' : planning ? 'being prepared' : `parts taught ${progress}`}</small>
        </div>
      </header>

      <div className="lecture__body">
        <aside className="lecture__outline" aria-label="Outline">
          {lecture.objectives.length > 0 && (
            <>
              <h4>{t('lecture.willBeAble')}</h4>
              <ul>{lecture.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
            </>
          )}
          <h4>{t('lecture.parts')}</h4>
          <ol>
            {lecture.sections.map((s, i) => (
              <li key={i} className={i < lecture.position ? 'lecture__done' : i === lecture.position && !finished ? 'lecture__next' : ''}>
                {i < lecture.position && <Check size={12} />} {s.title}
              </li>
            ))}
          </ol>
        </aside>

        <div className="lecture__stream" aria-live="polite">
          {turns.map((t) => <Bubble key={t.id} turn={t} lecture={lecture} />)}
          {busy && <div className="lecture__working" role="status"><span className="lecture__dots" aria-hidden /> {activity?.status ?? 'Working...'}{(activity?.pending ?? 0) > 1 && ` (${(activity?.pending ?? 1) - 1} more waiting)`}</div>}
          {activity?.error && !busy && <p className="error-text" role="alert">{activity.error}</p>}
          <div ref={end} />
        </div>
      </div>

      <footer className="lecture__controls">
        {hand && (
          <div className="lecture__hand">
            <div className="lecture__kinds" role="radiogroup" aria-label={t('lecture.kinds')}>
              <button role="radio" aria-checked={kind === 'question'} className={`btn btn--small ${kind === 'question' ? 'btn--primary' : ''}`} onClick={() => setKind('question')}>{t('lecture.question')}</button>
              <button role="radio" aria-checked={kind === 'opinion'} className={`btn btn--small ${kind === 'opinion' ? 'btn--primary' : ''}`} onClick={() => setKind('opinion')}>{t('lecture.opinion')}</button>
            </div>
            <textarea ref={box} value={said} rows={3} placeholder={kind === 'question' ? t('lecture.ph.question') : t('lecture.ph.opinion')} onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); if (e.key === 'Escape') setHand(false); }} />
            <div className="lecture__row-end">
              {busy && <small className="muted">{t('lecture.waits')}</small>}
              <button className="btn btn--ghost" onClick={() => setHand(false)}>{t('lecture.lower')}</button>
              <button className="btn btn--primary" disabled={!said.trim()} onClick={send}><Send size={14} /> {t('lecture.say')}</button>
            </div>
          </div>
        )}
        <div className="lecture__buttons">
          {!finished && <button className="btn btn--primary" disabled={busy || planning} onClick={() => void continueLecture(lecture.id)}><Play size={14} /> {label}</button>}
          <button className={`btn ${hand ? 'btn--primary' : ''}`} disabled={planning} onClick={() => setHand((h) => !h)} aria-pressed={hand}><Hand size={14} /> {t('lecture.raise')} <kbd>H</kbd></button>
          {hasEnglish && <button className={`btn btn--ghost ${english ? 'btn--on' : ''}`} aria-pressed={english} onClick={() => setEnglish(!english)}><Languages size={14} /> {t('lecture.english')} {english ? t('lecture.on') : t('lecture.off')}</button>}
          {!planning && turns.length > 1 && <button className="btn btn--ghost" disabled={busy} onClick={() => void askForHomework(lecture.id)}><NotebookPen size={14} /> {t('lecture.askHomework')}</button>}
        </div>
      </footer>
    </div>
  );
}

export function LecturePage() {
  const t = useT();
  const openId = useBoundStore((s) => s.openLectureId);
  const lecture = useBoundStore((s) => s.lectures.find((l) => l.id === openId));
  // Going back to the list, or into another lecture, ends what was being read.
  useEffect(() => () => stopSpeaking(), [openId]);
  if (lecture) return <div className="lecture"><Room lecture={lecture} /></div>;
  return (
    <div className="lecture">
      <h2>{t('lecture.title')}</h2>
      <div className="lecture__start">
        <NewLecture />
        <PastLectures />
      </div>
    </div>
  );
}
