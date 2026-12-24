import type { StateCreator } from 'zustand';

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface PomodoroSlice {
  /** Null when the timer is off. */
  pomodoroPhase: PomodoroPhase | null;
  /** When the phase ends; null while paused or waiting to be started. */
  pomodoroEndsAt: number | null;
  /** What is left while paused or waiting. */
  pomodoroLeftMs: number;
  /** Finished focus blocks: in this round, and today. */
  pomodoroRound: number;
  pomodoroToday: number;
  setPomodoro: (patch: Partial<Omit<PomodoroSlice, 'setPomodoro'>>) => void;
}

export const createPomodoroSlice: StateCreator<PomodoroSlice> = (set) => ({
  pomodoroPhase: null,
  pomodoroEndsAt: null,
  pomodoroLeftMs: 0,
  pomodoroRound: 0,
  pomodoroToday: 0,
  setPomodoro: (patch) => set(patch),
});
