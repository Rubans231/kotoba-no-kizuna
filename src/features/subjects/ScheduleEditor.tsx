import { Plus, X } from 'lucide-react';
import type { ScheduleSlot } from '../../core/types/subject';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** When a subject becomes the default. */
export function ScheduleEditor({ slots, onChange }: { slots: ScheduleSlot[]; onChange: (slots: ScheduleSlot[]) => void }) {
  const change = (index: number, patch: Partial<ScheduleSlot>) => onChange(slots.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));
  return (
    <>
      {slots.map((slot, i) => (
        <div key={i} className="row schedule-slot">
          <span className="day-picker">
            {DAYS.map((day, d) => (
              <button
                key={d}
                type="button"
                aria-label={DAY_NAMES[d]}
                aria-pressed={slot.days.includes(d)}
                onClick={() => change(i, { days: slot.days.includes(d) ? slot.days.filter((x) => x !== d) : [...slot.days, d].sort() })}
              >
                {day}
              </button>
            ))}
          </span>
          <input className="field" type="time" aria-label="From" value={slot.start} onChange={(e) => e.target.value && change(i, { start: e.target.value })} />
          <span className="muted">to</span>
          <input className="field" type="time" aria-label="To" value={slot.end} onChange={(e) => e.target.value && change(i, { end: e.target.value })} />
          <button type="button" className="btn btn--ghost btn--icon" aria-label="Remove this time" onClick={() => onChange(slots.filter((_, x) => x !== i))}>
            <X size={16} />
          </button>
        </div>
      ))}
      <button type="button" className="btn btn--small" onClick={() => onChange([...slots, { days: [0, 1, 2, 3, 4], start: '18:00', end: '19:00' }])}>
        <Plus size={14} /> Add a time
      </button>
    </>
  );
}
