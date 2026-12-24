import type { Assignment, AssignmentKind, LectureSection } from '../../core/types/lecture';
import { parseModelJson } from '../modelJson';

/** How long a lecture is: its sections. */
export const LENGTHS = { short: 3, normal: 5, long: 8 } as const;
export type LectureLength = keyof typeof LENGTHS;
export const MAX_SECTIONS = 10;

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const list = (value: unknown, max: number, each: number): string[] =>
  (Array.isArray(value) ? value : []).map((v) => text(v, each)).filter(Boolean).slice(0, max);

export interface Outline {
  title: string;
  opening: string;
  objectives: string[];
  sections: LectureSection[];
}

/** The model's plan of a lecture, tidied; null if there is nothing usable in it. */
export function parseOutline(raw: string): Outline | null {
  let data: Record<string, unknown>;
  try {
    data = parseModelJson<Record<string, unknown>>(raw);
  } catch {
    return null;
  }
  const sections = (Array.isArray(data.sections) ? data.sections : [])
    .map((s): LectureSection | null => {
      if (typeof s === 'string') return text(s, 90) ? { title: text(s, 90), points: [] } : null;
      const o = s as Record<string, unknown>;
      const title = text(o?.title ?? o?.name, 90);
      return title ? { title, points: list(o.points ?? o.key_points ?? o.keyPoints, 5, 200) } : null;
    })
    .filter((s): s is LectureSection => s !== null)
    .slice(0, MAX_SECTIONS);
  if (sections.length === 0) return null;
  return { title: text(data.title, 100), opening: text(data.opening, 1000), objectives: list(data.objectives, 5, 160), sections };
}

/** A plan without the model: what the topic says, split into parts. Better than no lecture. */
export function fallbackOutline(topic: string, subjectTopics: string[], count: number): Outline {
  const names = subjectTopics.filter((t) => t.trim()).slice(0, count);
  const steps = ['The big picture', 'The key ideas', 'How it works, step by step', 'Examples', 'Common mistakes', 'Putting it together', 'Going further', 'Review'];
  const sections: LectureSection[] = (names.length >= 2 ? names : steps.slice(0, count).map((s) => `${topic}: ${s.toLowerCase()}`)).map((title) => ({ title, points: [] }));
  return { title: topic, opening: '', objectives: [], sections };
}

export interface DraftAssignment {
  title: string;
  instructions: string;
  kind: AssignmentKind;
  days: number;
}

const KINDS: AssignmentKind[] = ['short_answer', 'essay', 'exercise', 'reflection'];

/** The homework the model proposed, tidied: at most `max`, each due in 1 to 14 days. */
export function parseAssignments(raw: string, max = 3): DraftAssignment[] {
  let data: unknown;
  try {
    data = parseModelJson<unknown>(raw);
  } catch {
    return [];
  }
  const items = Array.isArray(data) ? data : (data as { assignments?: unknown })?.assignments;
  return (Array.isArray(items) ? items : [])
    .map((item): DraftAssignment | null => {
      const o = item as Record<string, unknown>;
      const title = text(o?.title, 100);
      const instructions = typeof o?.instructions === 'string' ? o.instructions.trim().slice(0, 1500) : '';
      if (!title || !instructions) return null;
      const kind = KINDS.includes(o.kind as AssignmentKind) ? (o.kind as AssignmentKind) : 'short_answer';
      const days = Math.min(14, Math.max(1, Math.round(Number(o.days ?? o.due_in_days) || 3)));
      return { title, instructions, kind, days };
    })
    .filter((a): a is DraftAssignment => a !== null)
    .slice(0, max);
}

export interface Grade {
  score: number;
  feedback: string;
  strengths: string[];
  fixes: string[];
}

/** A grade, with the score from 0 to 100; null if the reply has none. */
export function parseGrade(raw: string): Grade | null {
  let data: Record<string, unknown>;
  try {
    data = parseModelJson<Record<string, unknown>>(raw);
  } catch {
    return null;
  }
  const score = Number(data.score);
  const feedback = typeof data.feedback === 'string' ? data.feedback.trim() : '';
  if (!Number.isFinite(score) || !feedback) return null;
  return { score: Math.min(100, Math.max(0, Math.round(score))), feedback: feedback.slice(0, 2500), strengths: list(data.strengths, 4, 200), fixes: list(data.fixes, 4, 200) };
}

/** A study day (YYYY-MM-DD) `days` after `day`. */
export function dayAfter(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export type Standing = 'open' | 'overdue' | 'submitted' | 'graded';

/** Where an assignment stands on a study day. */
export function standing(a: Pick<Assignment, 'status' | 'dueOn'>, day: string): Standing {
  if (a.status !== 'open') return a.status;
  return a.dueOn < day ? 'overdue' : 'open';
}

/** Days until it is due (negative when late). */
export function daysUntil(dueOn: string, day: string): number {
  const at = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((at(dueOn) - at(day)) / 86_400_000);
}

/** Open work first, the soonest due first; then what waits for a grade; then what is done, the latest first. */
export function inOrder(assignments: Assignment[], day: string): Assignment[] {
  const rank: Record<Standing, number> = { overdue: 0, open: 1, submitted: 2, graded: 3 };
  return [...assignments].sort((a, b) => {
    const [sa, sb] = [standing(a, day), standing(b, day)];
    if (rank[sa] !== rank[sb]) return rank[sa] - rank[sb];
    return sa === 'graded' || sa === 'submitted' ? (b.gradedAt ?? b.submittedAt ?? b.createdAt).localeCompare(a.gradedAt ?? a.submittedAt ?? a.createdAt) : a.dueOn.localeCompare(b.dueOn);
  });
}
