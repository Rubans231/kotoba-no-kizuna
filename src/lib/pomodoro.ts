import { useBoundStore } from '../store/useBoundStore';
import type { PomodoroPhase } from '../store/slices/createPomodoroSlice';
import { insertFocusBlock } from './studyDb';
import { notify } from './notify';
import { today } from './today';

const MINUTE = 60_000;

function phaseMs(phase: PomodoroPhase): number {
  const { focusMin, shortBreakMin, longBreakMin } = useBoundStore.getState().settings.pomodoro;
  return { focus: focusMin, shortBreak: shortBreakMin, longBreak: longBreakMin }[phase] * MINUTE;
}

function enter(phase: PomodoroPhase, running: boolean): void {
  const ms = phaseMs(phase);
  useBoundStore.getState().setPomodoro({
    pomodoroPhase: phase,
    pomodoroEndsAt: running ? Date.now() + ms : null,
    pomodoroLeftMs: ms,
  });
}

export function startPomodoro(): void {
  const { pomodoroPhase, pomodoroEndsAt, pomodoroLeftMs, setPomodoro } = useBoundStore.getState();
  if (!pomodoroPhase) enter('focus', true);
  else if (pomodoroEndsAt === null) setPomodoro({ pomodoroEndsAt: Date.now() + pomodoroLeftMs });
}

export function pausePomodoro(): void {
  const { pomodoroEndsAt, setPomodoro } = useBoundStore.getState();
  if (pomodoroEndsAt !== null) setPomodoro({ pomodoroEndsAt: null, pomodoroLeftMs: Math.max(0, pomodoroEndsAt - Date.now()) });
}

export function stopPomodoro(): void {
  useBoundStore.getState().setPomodoro({ pomodoroPhase: null, pomodoroEndsAt: null, pomodoroLeftMs: 0, pomodoroRound: 0 });
}

/** Skips the rest of the current block or break. A skipped focus block isn't counted. */
export function skipPomodoro(): void {
  const { pomodoroPhase } = useBoundStore.getState();
  if (pomodoroPhase) enter(pomodoroPhase === 'focus' ? 'shortBreak' : 'focus', true);
}

/** A short two-note chime, made here so that no sound file is needed. */
function chime(): void {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((frequency, i) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const start = audio.currentTime + i * 0.25;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.15, start);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.5);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch {
    // No sound output.
  }
}

function finishPhase(phase: PomodoroPhase): void {
  const store = useBoundStore.getState();
  const { autoStart, blocksPerRound, focusMin, sound } = store.settings.pomodoro;
  if (sound) chime();
  if (phase !== 'focus') {
    notify({ id: 'pomodoro', kind: 'done', title: 'The break is over' });
    enter('focus', autoStart);
    return;
  }
  const round = store.pomodoroRound + 1;
  const longBreak = round >= blocksPerRound;
  store.setPomodoro({ pomodoroRound: longBreak ? 0 : round, pomodoroToday: store.pomodoroToday + 1 });
  void insertFocusBlock(today(), focusMin);
  notify({ id: 'pomodoro', kind: 'done', title: `${focusMin} minutes of focus done`, text: longBreak ? 'Time for a long break.' : 'Time for a short break.' });
  enter(longBreak ? 'longBreak' : 'shortBreak', autoStart);
}

/** Call every second or so. */
export function tickPomodoro(): void {
  const { pomodoroPhase, pomodoroEndsAt } = useBoundStore.getState();
  if (pomodoroPhase && pomodoroEndsAt !== null && Date.now() >= pomodoroEndsAt) finishPhase(pomodoroPhase);
}
