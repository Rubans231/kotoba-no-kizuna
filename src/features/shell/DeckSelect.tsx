import { useBoundStore } from '../../store/useBoundStore';
import { deckPath } from '../../lib/study/decks';

interface DeckSelectProps {
  value: string;
  onChange: (deckId: string) => void;
  /** Adds an empty choice with this name. */
  none?: string;
  exclude?: ReadonlySet<string>;
}

export function DeckSelect({ value, onChange, none, exclude }: DeckSelectProps) {
  const decks = useBoundStore((s) => s.decks);
  const options = Object.keys(decks)
    .filter((id) => !exclude?.has(id))
    .map((id) => ({ id, path: deckPath(decks, id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {none !== undefined && <option value="">{none}</option>}
      {options.map(({ id, path }) => (
        <option key={id} value={id}>
          {path}
        </option>
      ))}
    </select>
  );
}
