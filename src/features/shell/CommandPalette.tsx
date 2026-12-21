import { useMemo, useState } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { ACTIONS, keysOf } from '../../lib/keybinds/actions';
import { describeBinding } from '../../lib/keybinds/combo';
import { Modal } from './Modal';

/** Every page and command, found by typing. Pages that are turned off in the sidebar are here too. */
export function CommandPalette() {
  const close = () => useBoundStore.getState().setPaletteOpen(false);
  const { mode, normal, vim } = useBoundStore((s) => s.settings.ui.keybinds);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);

  const items = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return ACTIONS.filter((a) => a.id !== 'palette.open' && words.every((w) => `${a.group} ${a.label}`.toLowerCase().includes(w)));
  }, [query]);
  const chosen = Math.min(at, items.length - 1);

  const choose = (index: number) => {
    const action = items[index];
    if (!action) return;
    close();
    // After the palette has closed, or its focus return would undo the action.
    window.setTimeout(action.run);
  };

  return (
    <Modal label="Search pages and commands" onClose={close} small>
      <div className="palette">
        <input
          className="field"
          autoFocus
          value={query}
          placeholder="Go to a page or run a command"
          aria-label="Search"
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) setAt(Math.min(chosen + 1, items.length - 1));
            else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) setAt(Math.max(chosen - 1, 0));
            else if (e.key === 'Enter' && !e.nativeEvent.isComposing) choose(chosen);
            else return;
            e.preventDefault();
          }}
        />
        <ul className="palette__list" role="listbox">
          {items.map((a, i) => (
            <li key={a.id} role="presentation">
              <button className="palette__item" role="option" aria-selected={i === chosen} onMouseMove={() => setAt(i)} onClick={() => choose(i)}>
                <span>
                  <span className="palette__group">{a.group}</span>
                  {a.label}
                </span>
                <span className="palette__keys">
                  {keysOf(a, mode, mode === 'vim' ? vim : normal).map((k) => (
                    <kbd key={k}>{describeBinding(k)}</kbd>
                  ))}
                </span>
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="muted" style={{ padding: 12 }}>Nothing matches.</li>}
        </ul>
      </div>
    </Modal>
  );
}
