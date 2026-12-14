import type { CardContent } from '../../core/types/study';

interface CardFieldsProps {
  value: CardContent;
  onChange: (value: CardContent) => void;
  autoFocus?: boolean;
}

/** The text of a card. */
export function CardFields({ value, onChange, autoFocus = false }: CardFieldsProps) {
  const set = (patch: Partial<CardContent>) => onChange({ ...value, ...patch });
  return (
    <>
      <label className="form-label">
        Front
        <textarea
          className="field"
          rows={2}
          autoFocus={autoFocus}
          value={value.front}
          placeholder="One question or term"
          onChange={(e) => set({ front: e.target.value })}
        />
      </label>
      <label className="form-label">
        Back
        <textarea
          className="field"
          rows={2}
          value={value.back}
          placeholder="The answer, as short as possible"
          onChange={(e) => set({ back: e.target.value })}
        />
      </label>
      <label className="form-label">
        Reading or pronunciation (optional)
        <input className="field" value={value.reading} onChange={(e) => set({ reading: e.target.value })} />
      </label>
      <label className="form-label">
        Notes (optional)
        <textarea
          className="field"
          rows={3}
          value={value.notes}
          placeholder="Context, an example, how it differs from something similar"
          onChange={(e) => set({ notes: e.target.value })}
        />
      </label>
      <label className="form-label">
        Memory hook (optional)
        <input
          className="field"
          value={value.mnemonic}
          placeholder="The odder and more personal, the better it sticks"
          onChange={(e) => set({ mnemonic: e.target.value })}
        />
      </label>
      <label className="form-label">
        Tags, separated by spaces (optional)
        <input
          className="field"
          key={value.tags.join(' ')}
          defaultValue={value.tags.join(' ')}
          onBlur={(e) => set({ tags: [...new Set(e.target.value.split(/[\s,]+/).filter(Boolean))] })}
        />
      </label>
    </>
  );
}
