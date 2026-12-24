export type CardState = 'new' | 'learning' | 'review' | 'relearning';

/** 1 again, 2 hard, 3 good, 4 easy. */
export type Rating = 1 | 2 | 3 | 4;

export interface Deck {
  id: string;
  parentId: string | null;
  name: string;
  description: string;
  /** Only what differs from the parent deck, or from the defaults in Settings. */
  options: Partial<StudyOptions>;
  createdAt: string;
}

export interface CardContent {
  front: string;
  /** Reading or pronunciation; empty when the topic has none. */
  reading: string;
  back: string;
  notes: string;
  mnemonic: string;
  tags: string[];
}

export interface StudyCard extends CardContent {
  id: string;
  deckId: string;
  characterId: string | null;
  state: CardState;
  due: string;
  /** FSRS: days until recall drops to 90%. */
  stability: number;
  /** FSRS: 1 (easy) to 10 (hard). */
  difficulty: number;
  scheduledDays: number;
  /** Which learning step comes next. */
  step: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
  suspended: boolean;
  /** Hidden until this time. */
  buriedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewEntry {
  id: string;
  cardId: string;
  deckId: string;
  day: string;
  reviewedAt: string;
  rating: Rating;
  stateBefore: CardState;
  durationMs: number;
  /** Extra practice that didn't change the schedule. */
  practice: boolean;
}

export interface StudyOptions {
  newPerDay: number;
  reviewsPerDay: number;
  newIgnoreReviewLimit: boolean;
  /** e.g. "1m 10m". Empty skips straight to reviews. */
  learningSteps: string;
  relearningSteps: string;
  /** Chance of still knowing a card when it comes up, 0.7-0.97. */
  desiredRetention: number;
  maxIntervalDays: number;
  newOrder: 'oldest' | 'random';
  mix: 'mixed' | 'reviews_first' | 'new_first';
  leechThreshold: number;
  leechAction: 'tag' | 'suspend';
  prompt: 'front' | 'back' | 'either';
  typeAnswer: boolean;
  /** Seconds before the answer is shown by itself; 0 is off. */
  answerLimitSec: number;
  /** Minutes before a session offers to stop; 0 is off. */
  sessionLimitMin: number;
}

export const DEFAULT_STUDY_OPTIONS: StudyOptions = {
  newPerDay: 20,
  reviewsPerDay: 200,
  newIgnoreReviewLimit: true,
  learningSteps: '1m 10m',
  relearningSteps: '10m',
  desiredRetention: 0.9,
  maxIntervalDays: 36500,
  newOrder: 'oldest',
  mix: 'mixed',
  leechThreshold: 8,
  leechAction: 'tag',
  prompt: 'front',
  typeAnswer: false,
  answerLimitSec: 0,
  sessionLimitMin: 0,
};

export interface PomodoroOptions {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  /** A long break after this many focus blocks. */
  blocksPerRound: number;
  /** Start the next block or break without asking. */
  autoStart: boolean;
  /** Start the timer with each study session. */
  startWithStudy: boolean;
  sound: boolean;
}

export const DEFAULT_POMODORO: PomodoroOptions = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  blocksPerRound: 4,
  autoStart: true,
  startWithStudy: false,
  sound: true,
};

/** What a study session goes through. */
export type SessionRequest =
  | { kind: 'due'; deckId: string | null; minutes?: number }
  /** Extra practice on chosen cards; doesn't change the schedule. */
  | { kind: 'practice'; title: string; cardIds: string[] };
