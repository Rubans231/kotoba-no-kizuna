const DAY_MS = 86_400_000;

/**
 * The study day a moment belongs to, as YYYY-MM-DD in local time. The day
 * starts at `startHour`, so that studying past midnight still counts for today.
 */
export function dayKey(time: Date | number, startHour: number): string {
  const d = new Date(time);
  d.setHours(d.getHours() - startHour);
  return formatDay(d);
}

function formatDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Noon, so that daylight saving changes can't move it to another day. */
export function dayToDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(day: string, count: number): string {
  const d = dayToDate(day);
  d.setDate(d.getDate() + count);
  return formatDay(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dayToDate(to).getTime() - dayToDate(from).getTime()) / DAY_MS);
}

/** When the study day `day` ends. */
export function endOfDay(day: string, startHour: number): Date {
  const d = dayToDate(addDays(day, 1));
  d.setHours(startHour, 0, 0, 0);
  return d;
}

/**
 * Days studied in a row, up to today or yesterday: today only breaks the
 * streak once it is over. With `restDay`, one missed day in any seven doesn't
 * break it either (but doesn't count).
 */
export function streak(studied: ReadonlySet<string>, today: string, restDay: boolean): number {
  let count = 0;
  let lastRest: string | null = null;
  let day = studied.has(today) ? today : addDays(today, -1);
  for (;;) {
    if (studied.has(day)) {
      count++;
    } else {
      const restAllowed = restDay && (lastRest === null || daysBetween(day, lastRest) >= 7);
      if (!restAllowed || !studied.has(addDays(day, -1))) return count;
      lastRest = day;
    }
    day = addDays(day, -1);
  }
}

export function longestStreak(studied: ReadonlySet<string>, restDay: boolean): number {
  let best = 0;
  for (const day of studied) {
    if (!studied.has(addDays(day, 1))) best = Math.max(best, streak(studied, day, restDay));
  }
  return best;
}
