import { Coffee, Pause, Play, SkipForward, Square, Timer } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { pausePomodoro, skipPomodoro, startPomodoro, stopPomodoro } from '../../lib/pomodoro';
import { formatClock, usePomodoroLeft } from './clock';
import '../../panels.css';
import './pomodoro.css';

const PHASE_NAMES = { focus: 'Focus', shortBreak: 'Short break', longBreak: 'Long break' } as const;

/** The timer's controls. `compact` leaves out the name and the count, for the narrow sidebar. */
export function PomodoroTimer({ compact = false }: { compact?: boolean }) {
  const phase = useBoundStore((s) => s.pomodoroPhase);
  const running = useBoundStore((s) => s.pomodoroEndsAt !== null);
  const doneToday = useBoundStore((s) => s.pomodoroToday);
  const focusMin = useBoundStore((s) => s.settings.pomodoro.focusMin);
  const left = usePomodoroLeft();

  if (!phase) {
    return (
      <button className="pomodoro pomodoro--off" onClick={startPomodoro} title={`Start a ${focusMin} minute focus block`}>
        <Timer size={18} />
        {!compact && <span>Focus for {focusMin} min</span>}
        {!compact && doneToday > 0 && <span className="pomodoro__count">{doneToday} today</span>}
      </button>
    );
  }
  const Icon = phase === 'focus' ? Timer : Coffee;
  return (
    <div className={`pomodoro ${phase === 'focus' ? '' : 'pomodoro--break'} ${compact ? 'pomodoro--compact' : ''}`}>
      {!compact && <Icon size={18} />}
      {!compact && <span>{PHASE_NAMES[phase]}</span>}
      <strong title={PHASE_NAMES[phase]}>{formatClock(left)}</strong>
      <span className="pomodoro__buttons">
        <button onClick={running ? pausePomodoro : startPomodoro} aria-label={running ? 'Pause timer' : 'Continue timer'}>
          {running ? <Pause size={15} /> : <Play size={15} />}
        </button>
        {!compact && (
          <>
            <button onClick={skipPomodoro} aria-label={phase === 'focus' ? 'Skip to the break' : 'Skip the break'}>
              <SkipForward size={15} />
            </button>
            <button onClick={stopPomodoro} aria-label="Stop timer">
              <Square size={15} />
            </button>
          </>
        )}
      </span>
    </div>
  );
}
