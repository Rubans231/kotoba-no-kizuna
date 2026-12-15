import { DEFAULT_POMODORO, DEFAULT_STUDY_OPTIONS } from './study';
import type { PomodoroOptions, StudyOptions } from './study';
import type { EngineSettings } from './engine';
import type { VoiceSettings } from './voice';
import type { SubjectChoice } from '../../lib/schedule';

/** What may leave this computer. Nothing, unless `enabled`. */
export interface NetworkSettings {
  enabled: boolean;
  web: boolean;
  youtube: boolean;
  /** The player's own SearXNG server; empty searches with DuckDuckGo. */
  searxngUrl: string;
}

/** Reading aids in the chat, for languages. */
export interface ChatViewSettings {
  /** Colour words by kind, and show their meaning on hover. */
  words: boolean;
  furigana: boolean;
  /** Whether the chat has a switch for each. Without one, it is off. */
  wordsSwitch: boolean;
  furiganaSwitch: boolean;
}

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
  /** The last subject the player picked by hand. */
  subjectChoice: SubjectChoice | null;
  network: NetworkSettings;
  chatView: ChatViewSettings;
  engines: EngineSettings;
  voice: VoiceSettings;
  /** Tell the player what happened elsewhere, in the corner. Errors always show. */
  notifications: boolean;
  /** A popup in the chat, or a page in the sidebar. */
  commissionsIn: 'chat' | 'page';
  /** Whether the first-run setup was done or skipped. */
  setupDone: boolean;
  /** The player stopped the background generation; it waits until they start it again. */
  generationPaused: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  loraEnabled: false,
  loraPaused: false,
  study: DEFAULT_STUDY_OPTIONS,
  pomodoro: DEFAULT_POMODORO,
  dayStartHour: 4,
  restDay: true,
  extraNew: { day: '', decks: {} },
  subjectChoice: null,
  network: { enabled: false, web: true, youtube: true, searxngUrl: '' },
  chatView: { words: false, furigana: false, wordsSwitch: true, furiganaSwitch: true },
  // The language model stays longest: conversations have pauses. ComfyUI takes the most memory.
  engines: { manage: true, idleMinutes: { llm: 10, comfy: 2, voice: 5, hearing: 5 }, models: {}, modelFolders: [], context: null },
  voice: { autoRead: false, autoReadSwitch: true, volume: 0.9, voices: {}, inputLanguage: '', headphones: false },
  notifications: true,
  commissionsIn: 'chat',
  setupDone: false,
  generationPaused: false,
};
