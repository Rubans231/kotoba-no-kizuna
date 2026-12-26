import { useEffect, useRef, useState } from 'react';
import { EyeOff, Moon, Pencil, Undo2, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { speakCard } from '../../lib/voice/voices';
import { SpeakButton } from '../voice/SpeakButton';
import { buddyLines, saidOf } from '../../data/buddyLines';
import type { BuddyLine } from '../../data/buddyLines';
import { deckPath } from '../../lib/study/decks';
import { formatInterval } from '../../lib/study/scheduler';
import { isRightAnswer } from '../../lib/study/search';
import { summarize } from '../../lib/study/stats';
import { buryCard, openDeck, saveCards } from '../../lib/studyActions';
import { skipPomodoro, startPomodoro } from '../../lib/pomodoro';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { useNow } from '../../lib/useNow';
import type { Rating, SessionRequest, StudyCard } from '../../core/types/study';
import { PomodoroTimer } from '../pomodoro/PomodoroTimer';
import { formatClock, usePomodoroLeft } from '../pomodoro/clock';
import { CardEditor } from '../browse/CardEditor';
import { Modal } from '../shell/Modal';
import { SaidText } from '../shell/SaidText';
import { useStudySession } from './useStudySession';
import '../../panels.css';
import './study.css';

const RATINGS: { rating: Rating; label: string; hint: string }[] = [
  { rating: 1, label: 'Again', hint: "Didn't know it" },
  { rating: 2, label: 'Hard', hint: 'Knew it, with real effort' },
  { rating: 3, label: 'Good', hint: 'Knew it' },
  { rating: 4, label: 'Easy', hint: 'Knew it at once' },
];

function Buddy({ line }: { line: BuddyLine }) {
  const characterId = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId ?? '');
  const { sprite } = useCompanionArt(characterId);
  return (
    <div className="buddy">
      {sprite && <img src={sprite} alt="" draggable={false} />}
      <SaidText said={saidOf(line)} language={useLanguage()} className="welcome__line" />
    </div>
  );
}

/** The language of the subject being learned: her lines are in it. */
function useLanguage(): string {
  return useBoundStore((s) => (s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0])?.language ?? '');
}

function useBuddyLines() {
  return buddyLines(
    useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId),
    useLanguage(),
  );
}

function Break({ onSkip }: { onSkip: () => void }) {
  const running = useBoundStore((s) => s.pomodoroEndsAt !== null);
  const left = usePomodoroLeft();
  return (
    <div className="interlude">
      <Buddy line={useBuddyLines().rest} />
      <p className="break-clock">{formatClock(left)}</p>
      <p className="muted">Stand up, look into the distance, drink something. What you just learned settles in the meantime.</p>
      <div className="row">
        {!running && (
          <button className="btn btn--primary" onClick={startPomodoro}>
            Start the break
          </button>
        )}
        <button className="btn" onClick={onSkip}>
          Skip the break
        </button>
      </div>
    </div>
  );
}

/** The bar that runs out while an answer is expected. */
function AnswerClock({ seconds, startedAt, onTimeUp }: { seconds: number; startedAt: number; onTimeUp: () => void }) {
  const callback = useRef(onTimeUp);
  useEffect(() => {
    callback.current = onTimeUp;
  });
  useEffect(() => {
    const timer = window.setTimeout(() => callback.current(), Math.max(0, startedAt + seconds * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [seconds, startedAt]);
  const left = 1 - (useNow(200) - startedAt) / (seconds * 1000);
  return (
    <div className="answer-clock" aria-hidden>
      <div style={{ width: `${Math.max(0, Math.min(1, left)) * 100}%` }} />
    </div>
  );
}

/** Not before the answer, if the card asks for this side. */
const canHear = (reversed: boolean, revealed: boolean) => !reversed || revealed;

function Face({ card, side, typed }: { card: StudyCard; side: 'question' | 'answer'; typed?: string }) {
  return (
    <>
      {side === 'answer' && card.reading && card.reading !== card.front && (
        <p className="flashcard__reading" lang="ja">
          {card.reading}
        </p>
      )}
      {typed !== undefined && typed.trim() !== '' && <p className="muted">You wrote: {typed}</p>}
      {side === 'answer' && card.notes && <p className="flashcard__notes">{card.notes}</p>}
      {side === 'answer' && card.mnemonic && <p className="flashcard__notes flashcard__mnemonic">{card.mnemonic}</p>}
    </>
  );
}

export function StudySession({ request }: { request: SessionRequest }) {
  const session = useStudySession(request);
  const { card, reversed, options, preview } = session;
  const decks = useBoundStore((s) => s.decks);
  const phase = useBoundStore((s) => s.pomodoroPhase);
  const focusRunning = useBoundStore((s) => s.pomodoroPhase === 'focus');
  const lines = useBuddyLines();

  const [revealed, setRevealed] = useState(false);
  const [typed, setTyped] = useState('');
  const [editing, setEditing] = useState(false);
  const [interlude, setInterlude] = useState<'break' | 'limit' | null>(null);
  const [stopped, setStopped] = useState(false);
  const deckId = request.kind === 'due' ? request.deckId : null;
  const limitMinutes = (request.kind === 'due' && request.minutes) || options.sessionLimitMin;
  const limitAt = useRef(0);
  /** Breaks that had already begun, or were skipped, don't interrupt. */
  const ignoredBreak = useRef(phase !== 'focus');

  // Runs once: the limit and the timer belong to the session, not to a card.
  useEffect(() => {
    limitAt.current = limitMinutes > 0 ? Date.now() + limitMinutes * 60_000 : Infinity;
    const { settings, pomodoroPhase } = useBoundStore.getState();
    if (settings.pomodoro.startWithStudy && !pomodoroPhase) startPomodoro();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { restartClock } = session;
  const leaveInterlude = () => {
    setInterlude(null);
    restartClock();
  };

  useEffect(() => {
    if (!focusRunning) return;
    ignoredBreak.current = false;
    // The break is over.
    setInterlude((now) => {
      if (now === 'break') restartClock();
      return now === 'break' ? null : now;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning]);

  const cleared = () => {
    setRevealed(false);
    setTyped('');
  };

  // Breaks and limits wait until a card is finished.
  const rate = (rating: Rating) => {
    session.rate(rating);
    cleared();
    const now = useBoundStore.getState().pomodoroPhase;
    if (now && now !== 'focus' && !ignoredBreak.current) setInterlude('break');
    else if (Date.now() >= limitAt.current) setInterlude('limit');
  };
  const undo = () => {
    session.undo();
    cleared();
    setStopped(false);
  };
  const suspend = () => {
    session.putAway((c) => saveCards([{ ...c, suspended: true }]));
    cleared();
  };
  const bury = () => {
    session.putAway(buryCard);
    cleared();
  };
  const close = () => openDeck(deckId);

  const finished = stopped || !card;
  const onKeyDown = (event: KeyboardEvent) => {
    if (editing || interlude) return;
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && event.key === 'z' && !typing) {
      event.preventDefault();
      if (session.canUndo) undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || finished) return;
    if (!revealed) {
      if (event.key === 'Enter' || (event.key === ' ' && !typing)) {
        event.preventDefault();
        setRevealed(true);
      }
    } else if (['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault();
      rate(Number(event.key) as Rating);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      rate(3);
    }
    if (typing) return;
    if (event.key === 'e') {
      event.preventDefault();
      setEditing(true);
    }
    if (event.key === 'r' && card && canHear(reversed, revealed)) speakCard(card);
    if (event.key === 'b') bury();
    if (event.key === 's') suspend();
  };
  const keyHandler = useRef(onKeyDown);
  useEffect(() => {
    keyHandler.current = onKeyDown;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const title = request.kind === 'practice' ? request.title : deckId ? deckPath(decks, deckId) : 'All decks';
  const total = session.done.length + session.remaining;
  const header = (
    <header className="study-header">
      <button className="btn btn--ghost btn--icon" aria-label="End session" onClick={close}>
        <X size={18} />
      </button>
      <span className="study-header__title">
        {title}
        {session.practice && <span className="muted"> · practice</span>}
      </span>
      <div className="progress study-header__progress" role="progressbar" aria-valuenow={session.done.length} aria-valuemax={total} aria-label="Session">
        <div style={{ width: `${total ? (session.done.length / total) * 100 : 0}%` }} />
      </div>
      <span className="muted">
        {session.remaining} left{session.waiting > 0 && `, ${session.waiting} learning`}
      </span>
      {phase && (
        <div style={{ width: 230 }}>
          <PomodoroTimer />
        </div>
      )}
    </header>
  );

  if (interlude === 'break') {
    return (
      <div className="study">
        {header}
        <Break
          onSkip={() => {
            ignoredBreak.current = true;
            skipPomodoro();
            leaveInterlude();
          }}
        />
      </div>
    );
  }

  const summary = summarize(session.done);
  if (interlude === 'limit' && !finished) {
    return (
      <div className="study">
        {header}
        <div className="interlude">
          <Buddy line={lines.done[0]} />
          <p>
            {limitMinutes} minutes, {summary.cards} card{summary.cards === 1 ? '' : 's'}. That's the plan for this session.
          </p>
          <div className="row">
            <button className="btn btn--primary" onClick={() => setStopped(true)}>
              Stop here
            </button>
            <button
              className="btn"
              onClick={() => {
                limitAt.current = Date.now() + limitMinutes * 60_000;
                leaveInterlude();
              }}
            >
              {limitMinutes} more minutes
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="study">
        {header}
        <div className="interlude">
          {summary.cards > 0 ? (
            <>
              <Buddy line={lines.done[summary.cards % lines.done.length]} />
              <p>
                {summary.cards} card{summary.cards === 1 ? '' : 's'} in {Math.max(1, Math.round(summary.minutes))} min
                {summary.retention !== null && ` · ${Math.round(summary.retention * 100)}% of reviews remembered`}
              </p>
            </>
          ) : (
            <Buddy line={lines.free} />
          )}
          {session.waiting > 0 && !stopped && <p className="muted">{session.waiting} more will be ready later today.</p>}
          <div className="row">
            <button className="btn btn--primary" onClick={close}>
              Done
            </button>
            {session.canUndo && (
              <button className="btn" onClick={undo}>
                <Undo2 size={15} /> Undo last
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const question = reversed ? card.back : card.front;
  const answer = reversed ? card.front : card.back;
  const right = options.typeAnswer && revealed && isRightAnswer(typed, reversed ? [card.front, card.reading] : [card.back, card.reading]);
  const now = new Date();

  return (
    <div className="study">
      {header}
      {!revealed && !editing && options.answerLimitSec > 0 && (
        <AnswerClock
          key={`${card.id}:${session.startedAt}`}
          seconds={options.answerLimitSec}
          startedAt={session.startedAt}
          onTimeUp={() => setRevealed(true)}
        />
      )}

      <main className="study__card">
        <article className="flashcard">
          <p className={`flashcard__front ${question.length > 24 ? 'flashcard__front--long' : ''}`}>{question}</p>
          {options.typeAnswer && !revealed && (
            <input
              key={card.id}
              className="field flashcard__input"
              autoFocus
              value={typed}
              placeholder="Type your answer"
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
          {revealed && (
            <div className="flashcard__answer">
              <p className={`flashcard__back ${right ? 'flashcard__back--right' : ''}`}>
                {answer || <span className="muted">No answer saved. Press e to add one.</span>}
              </p>
              <Face card={card} side="answer" typed={options.typeAnswer ? typed : undefined} />
            </div>
          )}
        </article>
      </main>

      <footer className="study__footer">
        {revealed ? (
          <div className="ratings">
            {RATINGS.map(({ rating, label, hint }) => (
              <button key={rating} className={`rating ${rating === 3 ? 'rating--good' : ''}`} title={`${hint} (${rating})`} onClick={() => rate(rating)}>
                {preview && <small>{formatInterval(preview[rating].due, now)}</small>}
                {label}
              </button>
            ))}
          </div>
        ) : (
          <button className="btn btn--primary btn--large study__reveal" onClick={() => setRevealed(true)}>
            Show answer
          </button>
        )}
        <div className="row study__tools">
          <button className="btn btn--ghost btn--small" disabled={!session.canUndo} onClick={undo} title="Undo (Ctrl+Z)">
            <Undo2 size={14} /> Undo
          </button>
          {canHear(reversed, revealed) && <SpeakButton id={card.id} label="Listen (r)" className="btn btn--ghost btn--small" onSpeak={() => speakCard(card)} />}
          <button className="btn btn--ghost btn--small" onClick={() => setEditing(true)} title="Edit (e)">
            <Pencil size={14} /> Edit
          </button>
          <button className="btn btn--ghost btn--small" onClick={bury} title="Hide until tomorrow (b)">
            <Moon size={14} /> Tomorrow
          </button>
          <button className="btn btn--ghost btn--small" onClick={suspend} title="Never show again, until you unsuspend it (s)">
            <EyeOff size={14} /> Suspend
          </button>
          <span className="muted study__keys">
            <kbd>Space</kbd> {revealed ? 'good' : 'show'} {revealed && <><kbd>1</kbd>–<kbd>4</kbd> rate</>}
          </span>
        </div>
      </footer>

      {editing && (
        <Modal
          label="Edit card"
          onClose={() => {
            setEditing(false);
            restartClock();
          }}
        >
          <CardEditor
            card={card}
            onClose={() => {
              setEditing(false);
              restartClock();
            }}
          />
        </Modal>
      )}
    </div>
  );
}
