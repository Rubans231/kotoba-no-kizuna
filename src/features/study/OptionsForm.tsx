import type { ReactNode } from 'react';
import { parseSteps } from '../../lib/study/scheduler';
import type { StudyOptions } from '../../core/types/study';
import '../../panels.css';

interface OptionsFormProps {
  /** What applies when an option isn't set here. */
  inherited: StudyOptions;
  /** What is set here. For the defaults themselves, everything. */
  values: Partial<StudyOptions>;
  onChange: (values: Partial<StudyOptions>) => void;
  /** For a deck: an option can go back to its inherited value. */
  canInherit: boolean;
}

/** The learning options: in Settings for every deck, or on a deck for just that one. */
export function OptionsForm({ inherited, values, onChange, canInherit }: OptionsFormProps) {
  const set = <K extends keyof StudyOptions>(key: K, value: StudyOptions[K] | undefined) => {
    const next = { ...values, [key]: value };
    if (value === undefined) delete next[key];
    onChange(next);
  };

  const line = (label: string, hint: string, control: ReactNode) => (
    <label className="setting">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      {control}
    </label>
  );

  type NumberKey = { [K in keyof StudyOptions]: StudyOptions[K] extends number ? K : never }[keyof StudyOptions];
  const number = (key: NumberKey, label: string, hint: string, min: number, max: number, scale = 1) =>
    line(
      label,
      hint,
      <input
        className="field"
        type="number"
        min={min}
        max={max}
        // Uncontrolled while typing, so that "2" can become "25" without being clamped on the way.
        key={`${key}:${values[key]}`}
        defaultValue={values[key] === undefined ? '' : Math.round((values[key] as number) * scale)}
        placeholder={canInherit ? `${Math.round(inherited[key] * scale)} (default)` : undefined}
        onBlur={(e) => {
          if (e.target.value === '') {
            if (canInherit) set(key, undefined);
            else e.target.value = String(Math.round(inherited[key] * scale));
            return;
          }
          const value = Math.min(max, Math.max(min, Math.round(Number(e.target.value)))) / scale;
          e.target.value = String(Math.round(value * scale));
          if (value !== values[key]) set(key, value);
        }}
      />,
    );

  type ChoiceKey = 'newOrder' | 'mix' | 'leechAction' | 'prompt';
  const choice = <K extends ChoiceKey>(key: K, label: string, hint: string, options: Record<StudyOptions[K], string>) =>
    line(
      label,
      hint,
      <select
        className="field"
        value={values[key] ?? ''}
        onChange={(e) => set(key, (e.target.value || undefined) as StudyOptions[K] | undefined)}
      >
        {canInherit && <option value="">{options[inherited[key]]} (default)</option>}
        {Object.entries<string>(options).map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>,
    );

  const toggle = (key: 'newIgnoreReviewLimit' | 'typeAnswer', label: string, hint: string) =>
    canInherit ? (
      line(
        label,
        hint,
        <select
          className="field"
          value={values[key] === undefined ? '' : String(values[key])}
          onChange={(e) => set(key, e.target.value === '' ? undefined : e.target.value === 'true')}
        >
          <option value="">{inherited[key] ? 'On' : 'Off'} (default)</option>
          <option value="true">On</option>
          <option value="false">Off</option>
        </select>,
      )
    ) : (
      line(label, hint, <input type="checkbox" checked={values[key]} onChange={(e) => set(key, e.target.checked)} />)
    );

  const steps = (key: 'learningSteps' | 'relearningSteps', label: string, hint: string) =>
    line(
      label,
      hint,
      <input
        className="field"
        key={`${key}:${values[key]}`}
        defaultValue={values[key] ?? ''}
        placeholder={canInherit ? `${inherited[key]} (default)` : 'none'}
        onBlur={(e) => {
          const text = e.target.value.trim().toLowerCase();
          if (parseSteps(text) === null) e.target.value = values[key] ?? '';
          else if (canInherit && text === '') set(key, undefined);
          else if (text !== values[key]) set(key, text);
        }}
      />,
    );

  return (
    <>
      <section className="card">
        <h3>Daily limits</h3>
        {number('newPerDay', 'New cards a day', 'Each one costs several reviews over the next weeks. 10 to 20 is sustainable for most people.', 0, 9999)}
        {number('reviewsPerDay', 'Most reviews a day', 'Keep it high: skipped reviews come back as forgotten cards.', 0, 9999)}
        {toggle('newIgnoreReviewLimit', 'New cards ignore the review limit', 'Off: a full day of reviews leaves no room for new cards.')}
      </section>

      <section className="card">
        <h3>Asking</h3>
        {choice('prompt', 'Show', 'Recalling the front from the back is harder, and builds active use.', {
          front: 'Front, recall the back',
          back: 'Back, recall the front',
          either: 'Either side',
        })}
        {toggle('typeAnswer', 'Type the answer', 'Writing it down keeps you honest about what you knew.')}
        {choice('mix', 'Order', 'Mixing makes it harder to guess from context, and helps you tell similar cards apart.', {
          mixed: 'New cards between reviews',
          reviews_first: 'Reviews first',
          new_first: 'New cards first',
        })}
        {choice('newOrder', 'New cards', 'Which ones come first.', { oldest: 'Oldest first', random: 'Random' })}
      </section>

      <section className="card">
        <h3>Time limits</h3>
        {number('answerLimitSec', 'Seconds per card', 'Then the answer is shown. If it takes longer, you are working it out rather than recalling it. 0 is off.', 0, 600)}
        {number('sessionLimitMin', 'Minutes per session', 'Then you are offered to stop. 0 is off.', 0, 240)}
      </section>

      <section className="card">
        <h3>Memory</h3>
        {number('desiredRetention', 'Wanted retention (%)', 'How many cards you still know when they come up. 90 is a good balance; 95 takes about twice the reviews.', 70, 97, 100)}
        {steps('learningSteps', 'Learning steps', 'When a new card comes back on its first day, e.g. 1m 10m.')}
        {steps('relearningSteps', 'Relearning steps', 'The same for a card you forgot.')}
        {number('leechThreshold', 'Forgotten this often', 'Then the card is a leech: rewrite it or split it, it takes more time than it is worth. 0 is off.', 0, 99)}
        {choice('leechAction', 'Leeches are', '', { tag: 'Tagged', suspend: 'Tagged and suspended' })}
        {number('maxIntervalDays', 'Longest interval (days)', '', 1, 36500)}
      </section>
    </>
  );
}
