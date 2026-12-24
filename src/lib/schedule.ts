import type { ScheduleSlot, Subject } from '../core/types/subject';

const DAY_MS = 86_400_000;

function at(day: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
}

interface Occurrence {
  subjectId: string;
  start: Date;
  end: Date;
}

/** Every slot that starts in the week up to `now`, or is still running. */
function occurrences(subjects: Subject[], now: Date): Occurrence[] {
  return Array.from({ length: 8 }, (_, back) => new Date(now.getTime() - back * DAY_MS)).flatMap((day) => {
    const weekday = (day.getDay() + 6) % 7;
    return subjects.flatMap(({ id, schedule }) =>
      schedule
        .filter((slot) => slot.days.includes(weekday) && slot.start !== slot.end)
        .map((slot) => {
          const start = at(day, slot.start);
          const sameDay = at(day, slot.end);
          const end = sameDay > start ? sameDay : at(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1), slot.end);
          return { subjectId: id, start, end };
        })
        .filter(({ start }) => start <= now),
    );
  });
}

/** The subject whose time it is. If two overlap, the one that started later. */
export function scheduledSubject(subjects: Subject[], now: Date): string | null {
  const running = occurrences(subjects, now).filter(({ end }) => now < end);
  running.sort((a, b) => b.start.getTime() - a.start.getTime());
  return running[0]?.subjectId ?? null;
}

export interface SubjectChoice {
  subjectId: string;
  /** When the player chose it. */
  at: string;
}

/**
 * The subject to show. The schedule decides, until the player picks another
 * one; that choice lasts until the schedule next changes. Outside any slot it
 * is the last choice, or else the first subject.
 */
export function currentSubject(subjects: Subject[], choice: SubjectChoice | null, now: Date): string | null {
  const chosen = choice && subjects.some((s) => s.id === choice.subjectId) ? choice : null;
  const scheduled = scheduledSubject(subjects, now);
  if (!scheduled) return chosen?.subjectId ?? subjects[0]?.id ?? null;
  if (!chosen) return scheduled;
  const boundaries = occurrences(subjects, now).flatMap(({ start, end }) => (end <= now ? [start, end] : [start]));
  const lastChange = Math.max(...boundaries.map((time) => time.getTime()));
  return new Date(chosen.at).getTime() >= lastChange ? chosen.subjectId : scheduled;
}

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** e.g. "Mon-Fri 18:00-19:00". */
export function describeSlot({ days, start, end }: ScheduleSlot): string {
  const sorted = [...days].sort();
  const consecutive = sorted.length > 2 && sorted[sorted.length - 1] - sorted[0] === sorted.length - 1;
  const names =
    sorted.length === 7
      ? 'Every day'
      : consecutive
        ? `${DAY_NAMES[sorted[0]]}-${DAY_NAMES[sorted[sorted.length - 1]]}`
        : sorted.map((day) => DAY_NAMES[day]).join(', ');
  return `${names} ${start}-${end}`;
}
