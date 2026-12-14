import { useBoundStore } from '../../../store/useBoundStore';
import { saveProfile, saveSettings } from '../../../lib/db';
import type { AppSettings } from '../../../core/types/settings';
import type { PomodoroOptions } from '../../../core/types/study';
import { OptionsForm } from '../../study/OptionsForm';
import '../../../panels.css';

function change(patch: Partial<AppSettings>): void {
  useBoundStore.getState().patchSettings(patch);
  void saveSettings(patch);
}

function NumberInput({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <input
      className="field"
      type="number"
      min={min}
      max={max}
      key={value}
      defaultValue={value}
      onBlur={(e) => {
        const next = Math.min(max, Math.max(min, Math.round(Number(e.target.value) || value)));
        e.target.value = String(next);
        if (next !== value) onChange(next);
      }}
    />
  );
}

export function GeneralSettings() {
  const { dayStartHour, restDay } = useBoundStore((s) => s.settings);
  const profile = useBoundStore((s) => s.profile);
  const setProfile = useBoundStore((s) => s.setProfile);
  return (
    <section className="card">
      <h3>You</h3>
      <label className="setting">
        <span>Name</span>
        <input
          className="field"
          key={profile?.username}
          defaultValue={profile?.username.replace(/_/g, ' ')}
          onBlur={(e) => {
            const username = e.target.value.trim();
            if (!profile || !username) return;
            setProfile({ ...profile, username });
            void saveProfile({ ...profile, username });
          }}
        />
      </label>
      <label className="setting">
        <span>
          A new day starts at
          <small>Studying past midnight still counts for the day before.</small>
        </span>
        <select className="field" value={dayStartHour} onChange={(e) => change({ dayStartHour: Number(e.target.value) })}>
          {[0, 1, 2, 3, 4, 5, 6].map((hour) => (
            <option key={hour} value={hour}>
              {hour}:00
            </option>
          ))}
        </select>
      </label>
      <label className="setting">
        <span>
          Rest day
          <small>One missed day a week doesn't break your streak. Missing a day barely affects a habit; giving up over it does.</small>
        </span>
        <input type="checkbox" checked={restDay} onChange={(e) => change({ restDay: e.target.checked })} />
      </label>
    </section>
  );
}

export function PomodoroSettings() {
  const pomodoro = useBoundStore((s) => s.settings.pomodoro);
  const set = (patch: Partial<PomodoroOptions>) => change({ pomodoro: { ...pomodoro, ...patch } });

  const number = (key: 'focusMin' | 'shortBreakMin' | 'longBreakMin' | 'blocksPerRound', label: string, max: number) => (
    <label className="setting">
      <span>{label}</span>
      <NumberInput value={pomodoro[key]} min={1} max={max} onChange={(value) => set({ [key]: value })} />
    </label>
  );
  const toggle = (key: 'autoStart' | 'startWithStudy' | 'sound', label: string, hint?: string) => (
    <label className="setting">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" checked={pomodoro[key]} onChange={(e) => set({ [key]: e.target.checked })} />
    </label>
  );

  return (
    <section className="card">
      <h3>Pomodoro timer</h3>
      <p className="muted" style={{ marginBottom: 8 }}>
        Blocks of focus with breaks between. Breaks never interrupt a card. Start it in the sidebar.
      </p>
      {number('focusMin', 'Focus (minutes)', 180)}
      {number('shortBreakMin', 'Short break (minutes)', 60)}
      {number('longBreakMin', 'Long break (minutes)', 120)}
      {number('blocksPerRound', 'Long break after this many blocks', 12)}
      {toggle('startWithStudy', 'Start with each study session')}
      {toggle('autoStart', 'Start the next block or break by itself')}
      {toggle('sound', 'Chime at the end of each')}
    </section>
  );
}

export function StudyDefaults() {
  const study = useBoundStore((s) => s.settings.study);
  return (
    <>
      <p className="muted" style={{ marginBottom: 12 }}>
        For every deck. A deck can have its own under <strong>Options</strong>. The defaults are a good place to start.
      </p>
      <OptionsForm inherited={study} values={study} onChange={(values) => change({ study: { ...study, ...values } })} canInherit={false} />
    </>
  );
}
