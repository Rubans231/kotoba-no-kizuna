import { DEFAULT_POMODORO, DEFAULT_STUDY_OPTIONS } from './study';
import type { PomodoroOptions, StudyOptions } from './study';

export interface AppSettings {
  /** Experimental: train a LoRA per generated companion and draw her with it instead of her reference images. */
  loraEnabled: boolean;
  /** Set by the pause button; survives a restart. */
  loraPaused: boolean;
  /** For every deck that doesn't set its own. */
  study: StudyOptions;
  pomodoro: PomodoroOptions;
  /** The hour at which a new study day starts. */
  dayStartHour: number;
  /** Whether one missed day a week keeps the streak. */
  restDay: boolean;
  /** New cards allowed on top of the limit, on one day only. */
  extraNew: { day: string; decks: Record<string, number> };
}

export const DEFAULT_SETTINGS: AppSettings = {
  loraEnabled: false,
  loraPaused: false,
  study: DEFAULT_STUDY_OPTIONS,
  pomodoro: DEFAULT_POMODORO,
  dayStartHour: 4,
  restDay: true,
  extraNew: { day: '', decks: {} },
};
