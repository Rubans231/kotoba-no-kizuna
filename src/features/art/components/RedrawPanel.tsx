import { useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { canDraw } from '../../../lib/generation/assets';
import './redraw.css';

export interface RedrawItem {
  key: string;
  name: string;
  /** The picture as it is, or null while it isn't drawn. */
  picture: ReactNode | null;
  /** Being drawn now. */
  busy: boolean;
}

/**
 * A button that opens the pictures the background generation drew of someone
 * (chibi poses, expression frames), each with Redraw, and Redraw all: one that
 * came out wrong is forgotten and drawn again.
 */
export function RedrawPanel({ label, title, hint, items, onRedraw, onRedrawAll, disabled, className = '', toggleClassName = 'redraw__toggle' }: {
  label: string;
  title: string;
  hint: string;
  items: RedrawItem[];
  onRedraw: (key: string) => void;
  onRedrawAll: () => void;
  disabled?: boolean;
  className?: string;
  /** The button's look where it sits: a pill over a picture by default. */
  toggleClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  // Read for the re-render; canDraw says what it means.
  useBoundStore((s) => s.engines.comfy);
  const drawn = items.filter((item) => item.picture);

  return (
    <div className={`redraw ${className}`}>
      <button type="button" className={toggleClassName} onClick={() => setOpen((o) => !o)} aria-expanded={open} title={title}>
        <RefreshCw size={13} /> {label}
      </button>
      {open && (
        <div className="redraw__panel" role="dialog" aria-label={title}>
          <div className="redraw__head">
            <b>{title}</b>
            <button type="button" className="redraw__close" onClick={() => setOpen(false)} aria-label="Close">
              <X size={14} />
            </button>
          </div>
          <p className="redraw__hint">{hint}</p>
          {items.length === 0 ? (
            <p className="redraw__hint">Nothing is drawn yet.</p>
          ) : (
            <ul className="redraw__items">
              {items.map((item) => (
                <li key={item.key} className="redraw__item">
                  <div className="redraw__thumb">{item.picture ?? <small>{item.busy ? 'Drawing...' : 'Not drawn yet'}</small>}</div>
                  <span>{item.name}</span>
                  <button type="button" disabled={disabled || !item.picture || item.busy} onClick={() => onRedraw(item.key)}>
                    Redraw
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="redraw__foot">
            <button type="button" disabled={disabled || drawn.length === 0} onClick={onRedrawAll}>
              Redraw all
            </button>
            {!canDraw() ? <small>ComfyUI isn't set up: they are drawn once it is.</small> : paused ? <small>Background generation is paused: they are drawn when it resumes.</small> : null}
          </div>
        </div>
      )}
    </div>
  );
}
