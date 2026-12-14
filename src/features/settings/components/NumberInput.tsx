interface NumberInputProps {
  value: number;
  min: number;
  max: number;
  label?: string;
  onChange: (value: number) => void;
}

/** Takes effect when left, so that half-typed numbers don't. */
export function NumberInput({ value, min, max, label, onChange }: NumberInputProps) {
  return (
    <input
      className="field"
      type="number"
      min={min}
      max={max}
      aria-label={label}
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
