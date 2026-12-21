/** Lecture mode: a lesson a companion teaches section by section, and the homework from it (src/lib/lecture/). */
export interface LectureSection {
  title: string;
  /** What this part has to get across. */
  points: string[];
}

export type LectureStatus = 'planning' | 'running' | 'done';

export interface Lecture {
  id: string;
  subjectId: string;
  /** The companion who teaches, and who she is. */
  instanceId: string;
  characterId: string;
  topic: string;
  title: string;
  objectives: string[];
  sections: LectureSection[];
  /** Sections taught so far: the next to teach is this one. */
  position: number;
  status: LectureStatus;
  createdAt: string;
  updatedAt: string;
}

export type TurnKind = 'lecture' | 'hand' | 'answer' | 'recap' | 'homework';

export interface LectureTurn {
  id: string;
  lectureId: string;
  who: 'teacher' | 'student';
  kind: TurnKind;
  /** The section it was said in; -1 before the first. */
  section: number;
  text: string;
  createdAt: string;
}

/** What the player says when they raise a hand. */
export type HandKind = 'question' | 'opinion';

export type AssignmentKind = 'short_answer' | 'essay' | 'exercise' | 'reflection';
export type AssignmentStatus = 'open' | 'submitted' | 'graded';

export interface Assignment {
  id: string;
  subjectId: string;
  /** Null when it was asked for on its own. */
  lectureId: string | null;
  instanceId: string;
  characterId: string;
  title: string;
  instructions: string;
  kind: AssignmentKind;
  /** A study day, YYYY-MM-DD. */
  dueOn: string;
  status: AssignmentStatus;
  answer: string;
  attempts: number;
  score: number | null;
  feedback: string;
  createdAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
}

export const ASSIGNMENT_KINDS: Record<AssignmentKind, string> = {
  short_answer: 'Short answer',
  essay: 'Essay',
  exercise: 'Exercise',
  reflection: 'Reflection',
};
