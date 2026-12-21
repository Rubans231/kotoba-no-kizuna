import { useEffect, useState } from 'react';
import { Plus, RotateCcw, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeUi } from '../../../lib/uiSettings';
import type { KeyMode } from '../../../core/types/ui';
import { ACTIONS, actionById, bindingsFor, keysOf } from '../../../lib/keybinds/actions';
import { describeBinding, findConflict, stepFromEvent } from '../../../lib/keybinds/combo';
import { holdKeys } from '../../../lib/keybinds/useKeybinds';

/** Steps pressed with less pause than this make one binding. */
const CHORD_MS = 1000;

/** Waits for the player to press a key, or a chord, and says what it was. */
function Recorder({ onDone, onCancel }: { onDone: (binding: string) => void; onCancel: () => void }) {
  const [steps, setSteps] = useState<string[]>([]);
  useEffect(() => {
    const release = holdKeys();
    let timer: number | undefined;
    const got: string[] = [];
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return onCancel();
      if (event.key === 'Enter' && got.length) {
        window.clearTimeout(timer);
        return onDone(got.join(' '));
      }
      const step = stepFromEvent(event);
      if (!step) return;
      got.push(step);
      setSteps([...got]);
      window.clearTimeout(timer);
      // Any key with Ctrl, Alt or Meta stands alone; a plain one may begin a chord.
      timer = window.setTimeout(() => onDone(got.join(' ')), /(Ctrl|Alt|Meta)\+|^F\d+$/.test(step) ? 150 : CHORD_MS);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.clearTimeout(timer);
      release();
    };
  }, [onDone, onCancel]);
  return (
    <span className="muted" role="status">
      {steps.length ? describeBinding(steps.join(' ')) : 'Press the keys'}... (Enter: done, Esc: cancel)
    </span>
  );
}

export function KeySettings() {
  const { mode, normal, vim } = useBoundStore((s) => s.settings.ui.keybinds);
  const saved = mode === 'vim' ? vim : normal;
  const [recording, setRecording] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const bindings = bindingsFor(mode, saved);

  const setKeys = (id: string, keys: string[] | null) => {
    const next = { ...saved };
    if (keys === null) delete next[id];
    else next[id] = keys;
    changeUi({ keybinds: { mode, normal, vim, [mode]: next } });
  };

  const add = (id: string, binding: string) => {
    setRecording(null);
    const clash = findConflict(bindings, binding, id);
    if (clash) return setProblem(`${describeBinding(binding)} is already used by "${actionById(clash)?.label}". Change that one first.`);
    setProblem(null);
    setKeys(id, [...(bindings[id] ?? []), binding]);
  };

  const remove = (id: string, binding: string) => {
    const action = actionById(id)!;
    const rest = (bindings[id] ?? []).filter((b) => b !== binding);
    if (action.locked && rest.length === 0) return setProblem(`"${action.label}" keeps at least one key, so the app can always be reached.`);
    setProblem(null);
    setKeys(id, rest);
  };

  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = ACTIONS.filter((a) => words.every((w) => `${a.group} ${a.label}`.toLowerCase().includes(w)));
  const groups = [...new Set(shown.map((a) => a.group))];

  return (
    <section className="card">
      <h3>Keys</h3>
      <label className="setting">
        <span>
          Style
          <small>
            Normal: <kbd>Alt</kbd>+<kbd>1</kbd> for pages, <kbd>Ctrl</kbd>+<kbd>B</kbd> for the sidebar. Vim: also <kbd>g</kbd> then <kbd>h</kbd> for
            Home, <kbd>j</kbd>/<kbd>k</kbd> to scroll. Each style keeps its own changes.
          </small>
        </span>
        <select className="field" value={mode} onChange={(e) => changeUi({ keybinds: { mode: e.target.value as KeyMode, normal, vim } })}>
          <option value="normal">Normal</option>
          <option value="vim">Vim</option>
        </select>
      </label>
      <input className="field" value={filter} placeholder="Find an action" aria-label="Find an action" onChange={(e) => setFilter(e.target.value)} style={{ margin: '8px 0' }} />
      {problem && <p className="error-text" role="alert">{problem}</p>}

      {groups.map((group) => (
        <div key={group}>
          <h3 style={{ margin: '16px 0 4px' }}>{group}</h3>
          {shown
            .filter((a) => a.group === group)
            .map((a) => {
              const keys = keysOf(a, mode, saved);
              return (
                <div className="keys-row" key={a.id}>
                  <span>{a.label}</span>
                  <span className="keys-row__keys">
                    {keys.length === 0 && recording !== a.id && <span className="muted">no key</span>}
                    {keys.map((k) => (
                      <span className="key-chip" key={k}>
                        <kbd>{describeBinding(k)}</kbd>
                        <button aria-label={`Remove ${describeBinding(k)} from ${a.label}`} onClick={() => remove(a.id, k)}>
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    {recording === a.id ? (
                      <Recorder onDone={(b) => add(a.id, b)} onCancel={() => setRecording(null)} />
                    ) : (
                      <button className="btn btn--ghost btn--icon" aria-label={`Add a key to ${a.label}`} onClick={() => setRecording(a.id)}>
                        <Plus size={14} />
                      </button>
                    )}
                    {a.id in saved && (
                      <button className="btn btn--ghost btn--icon" aria-label={`Reset the keys of ${a.label}`} title="Back to the default" onClick={() => setKeys(a.id, null)}>
                        <RotateCcw size={13} />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
        </div>
      ))}
      <button className="btn" style={{ marginTop: 16 }} onClick={() => changeUi({ keybinds: { mode, normal, vim, [mode]: {} } })}>
        Restore the default keys for this style
      </button>
    </section>
  );
}
