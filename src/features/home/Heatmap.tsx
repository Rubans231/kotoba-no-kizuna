import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { addDays, dayToDate, longestStreak, streak } from '../../lib/study/day';
import { countByDay, forecast } from '../../lib/study/stats';
import { today as studyToday } from '../../lib/studyActions';
import '../../panels.css';
import './home.css';

type Range = 'Year' | 'Month' | 'Week';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const CELL = 14;
const GAP = 4;
const STEP = CELL + GAP;
const LEFT = 22;
const TOP = 22;

/** Monday is 0. */
const weekday = (day: string) => (dayToDate(day).getDay() + 6) % 7;
const monthName = (date: Date) => date.toLocaleDateString('en', { month: 'short' });
const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;

function daysFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

/** Cut-offs between the four shades: quarters of the days studied so far. */
function thresholds(counts: number[]): number[] {
  const sorted = counts.filter((n) => n > 0).sort((a, b) => a - b);
  return [0.25, 0.5, 0.75].map((q) => sorted[Math.floor(q * (sorted.length - 1))] ?? 0);
}

/** How much was studied each day, and how much is coming. */
export function Heatmap() {
  const reviews = useBoundStore((s) => s.reviews);
  const cards = useBoundStore((s) => s.cards);
  const { dayStartHour, restDay } = useBoundStore((s) => s.settings);
  const today = studyToday();
  const [range, setRange] = useState<Range>('Year');
  /** Years, months or weeks back from now. */
  const [back, setBack] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);

  const counts = useMemo(() => countByDay(reviews), [reviews]);
  const upcoming = useMemo(() => {
    const days = forecast(Object.values(cards), today, 366, dayStartHour);
    return new Map(days.map(({ day, count }) => [day, count]));
  }, [cards, today, dayStartHour]);
  const cutoffs = useMemo(() => thresholds([...counts.values()]), [counts]);
  const studied = useMemo(() => new Set(counts.keys()), [counts]);
  const current = streak(studied, today, restDay);

  const move = (by: number) => {
    setBack((b) => b + by);
    setHovered(null);
  };

  let days: string[];
  let title: string;
  if (range === 'Year') {
    const year = Number(today.slice(0, 4)) - back;
    const leap = new Date(year, 1, 29).getMonth() === 1;
    days = daysFrom(`${year}-01-01`, leap ? 366 : 365);
    title = String(year);
  } else if (range === 'Month') {
    const [year, month] = today.split('-').map(Number);
    const first = new Date(year, month - 1 - back, 1, 12);
    const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    days = daysFrom(`${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`, length);
    title = `${monthName(first)} ${first.getFullYear()}`;
  } else {
    const monday = addDays(today, -weekday(today) - back * 7);
    days = daysFrom(monday, 7);
    const date = dayToDate(monday);
    title = `Week of ${date.getDate()} ${monthName(date)}`;
  }

  const level = (count: number) => (count === 0 ? 0 : 1 + cutoffs.filter((cutoff) => count > cutoff).length);
  const shade = (day: string) => {
    if (day > today) return upcoming.get(day) ? 'heat--due' : 'heat--0';
    return `heat--${level(counts.get(day) ?? 0)}`;
  };
  const describe = (day: string) => {
    const date = dayToDate(day).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const n = day > today ? (upcoming.get(day) ?? 0) : (counts.get(day) ?? 0);
    return `${date}: ${n} card${n === 1 ? '' : 's'} ${day > today ? 'due' : 'studied'}`;
  };

  const offset = weekday(days[0]);
  const columns = Math.ceil((offset + days.length) / 7);
  const inPeriod = days.filter((day) => counts.has(day));
  const total = inPeriod.reduce((sum, day) => sum + (counts.get(day) ?? 0), 0);

  return (
    <section className="card">
      <div className="row row--between" style={{ marginBottom: 16 }}>
        <span className="card-label">Activity</span>
        <div className="row">
          <span
            className="streak"
            title={`Longest: ${longestStreak(studied, restDay)} days.${restDay ? ' One missed day a week is forgiven.' : ''}`}
          >
            <Flame size={15} fill={studied.has(today) ? 'currentColor' : 'none'} />
            <strong>{current}</strong> day streak
          </span>
          <span className="stepper">
            <button aria-label="Earlier" onClick={() => move(1)}>
              <ChevronLeft size={15} />
            </button>
            {title}
            <button aria-label="Later" disabled={back === 0} onClick={() => move(-1)}>
              <ChevronRight size={15} />
            </button>
          </span>
          <span className="segmented">
            {(['Year', 'Month', 'Week'] as const).map((r) => (
              <button
                key={r}
                aria-pressed={range === r}
                onClick={() => {
                  setRange(r);
                  setBack(0);
                  setHovered(null);
                }}
              >
                {r}
              </button>
            ))}
          </span>
        </div>
      </div>

      {range === 'Year' ? (
        <svg
          className="heatmap"
          viewBox={`0 0 ${LEFT + columns * STEP} ${TOP + 7 * STEP}`}
          role="img"
          aria-label={`${total} cards studied on ${inPeriod.length} days in ${title}`}
          onMouseLeave={() => setHovered(null)}
        >
          {WEEKDAYS.map((name, i) => (
            <text key={i} x={6} y={TOP + i * STEP + CELL / 2} dominantBaseline="central" textAnchor="middle">
              {name}
            </text>
          ))}
          {days
            .filter((day) => day === firstOfMonth(day))
            .map((day) => (
              <text key={day} x={LEFT + Math.floor((offset + days.indexOf(day)) / 7) * STEP} y={10}>
                {monthName(dayToDate(day))}
              </text>
            ))}
          {days.map((day, i) => (
            // The square under each cell includes the gap, so that hovering never falls between two.
            <g
              key={day}
              transform={`translate(${LEFT + Math.floor((offset + i) / 7) * STEP} ${TOP + ((offset + i) % 7) * STEP})`}
              onMouseEnter={() => setHovered(day)}
            >
              <rect width={STEP} height={STEP} fill="transparent" />
              <rect width={CELL} height={CELL} rx={3} className={`heat ${shade(day)} ${day === today ? 'heat--today' : ''}`} />
            </g>
          ))}
        </svg>
      ) : (
        <div className={`heat-calendar ${range === 'Week' ? 'heat-calendar--week' : ''}`} onMouseLeave={() => setHovered(null)}>
          {WEEKDAYS.map((name, i) => (
            <span key={i} className="muted">
              {name}
            </span>
          ))}
          {days.map((day, i) => (
            <div
              key={day}
              className={`heat-day heat ${shade(day)} ${day === today ? 'heat--today' : ''}`}
              style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
              onMouseEnter={() => setHovered(day)}
            >
              <small>{Number(day.slice(8))}</small>
              <strong>{(day > today ? upcoming.get(day) : counts.get(day)) || ''}</strong>
            </div>
          ))}
        </div>
      )}

      <div className="row row--between muted" style={{ marginTop: 12 }}>
        <span aria-live="polite">
          {hovered ? describe(hovered) : `${total} card${total === 1 ? '' : 's'} on ${inPeriod.length} day${inPeriod.length === 1 ? '' : 's'}`}
        </span>
        <span className="row" style={{ gap: 4 }}>
          Less
          {[0, 1, 2, 3, 4].map((n) => (
            <i key={n} className={`heat-key heat--${n}`} />
          ))}
          More
          <i className="heat-key heat--due" style={{ marginLeft: 10 }} /> Coming up
        </span>
      </div>
    </section>
  );
}
