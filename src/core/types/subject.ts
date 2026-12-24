/** A time set aside for a subject. `end` may be past midnight, e.g. 22:00-01:00. */
export interface ScheduleSlot {
  /** 0 is Monday. The day the slot starts on. */
  days: number[];
  /** HH:MM */
  start: string;
  end: string;
}

export interface Subject {
  id: string;
  name: string;
  /** The goal, and what to stick to. Companions follow it. */
  description: string;
  level: string;
  topics: string[];
  /** ISO code when the subject is a language, else empty. */
  language: string;
  deckId: string;
  schedule: ScheduleSlot[];
  createdAt: string;
}

/** Text to learn from. */
export interface Material {
  id: string;
  subjectId: string;
  title: string;
  /** Where it came from; empty when pasted or opened from a file. */
  url: string;
  text: string;
  createdAt: string;
}

export const LANGUAGE_NAMES: Record<string, string> = {
  ja: 'Japanese',
  zh: 'Chinese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  ar: 'Arabic',
  hi: 'Hindi',
  nl: 'Dutch',
};
