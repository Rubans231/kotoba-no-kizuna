import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { ExternalLink, GripHorizontal, Minus, Pause, Play } from 'lucide-react';
import type { CSSProperties } from 'react';
import { resolvePersona } from '../../lib/personaResolver';
import { hasBuiltInArt } from '../../data/companionArt';
import { useBoundStore } from '../../store/useBoundStore';
import { countMissing, pauseGeneration, resumeGeneration } from '../../lib/generation/queue';
import { changeUi } from '../../lib/uiSettings';
import { EMOTIONS } from '../../lib/emotionSet';
import { TRAINING_SET_SIZE } from '../../lib/trainingSet';
import './generation.css';

interface Pos {
  x: number;
  y: number;
}

/**
 * A card that is moved by its handle and remembers where it was left (`settings.ui[key]`).
 * Double-click the handle to put it back. The buttons in the handle keep their clicks.
 */
function useDragBar(key: 'barPos' | 'studioBarPos') {
  const saved = useBoundStore((s) => s.settings.ui[key]);
  const [moving, setMoving] = useState<Pos | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const pos = moving ?? saved;
  const latest = useRef<Pos | null>(null);
  latest.current = moving;
  const drop = (keep: boolean) => {
    if (!grab.current) return;
    grab.current = null;
    document.documentElement.classList.remove('dragging-card');
    if (keep && latest.current) changeUi({ [key]: latest.current });
    setMoving(null);
  };
  const clamp = (p: Pos, box: HTMLElement): Pos => ({
    x: Math.min(Math.max(0, p.x), window.innerWidth - box.offsetWidth),
    y: Math.min(Math.max(0, p.y), window.innerHeight - box.offsetHeight),
  });
  return {
    style: pos ? { left: `min(${pos.x}px, calc(100vw - 290px))`, top: `min(${pos.y}px, calc(100vh - 60px))`, right: 'auto' } : undefined,
    placed: Boolean(pos),
    handle: {
      title: 'Drag to move; double-click to put it back',
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if ((e.target as HTMLElement).closest('button') || e.button !== 0) return;
        // No text selection, image drag or focus change underneath while the card moves.
        e.preventDefault();
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        grab.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.documentElement.classList.add('dragging-card');
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!grab.current) return;
        setMoving(clamp({ x: e.clientX - grab.current.dx, y: e.clientY - grab.current.dy }, e.currentTarget.parentElement!));
      },
      onPointerUp: () => drop(true),
      onPointerCancel: () => drop(false),
      // Released outside the window, or the capture taken away: it stops following the pointer.
      onLostPointerCapture: () => drop(true),
      onDoubleClick: () => changeUi({ [key]: null }),
    },
  };
}

/** Shrinks the cards to pills (Settings > Appearance has them hidden too). */
function MinimizeButton() {
  return (
    <button className="btn btn--icon" aria-label="Shrink" title="Shrink to a small pill (hide them in Settings > Appearance)" onClick={() => changeUi({ floatingCards: 'minimized' })}>
      <Minus size={14} />
    </button>
  );
}

/** A card shrunk: a ring of progress; its label on hover; a click brings the cards back. */
function Pill({ percent, label, style, onOpen }: { percent: number; label: string; style?: CSSProperties; onOpen?: () => void }) {
  return (
    <button
      className="generation-pill"
      style={{ ...style, '--p': `${percent}%` } as CSSProperties}
      title={`${label}. Click to show the card${onOpen ? ', double-click to open the Studio' : ''}.`}
      aria-label={label}
      onClick={() => changeUi({ floatingCards: 'shown' })}
      onDoubleClick={onOpen}
    >
      <span>{percent}%</span>
    </button>
  );
}

/** Top right, while something is made in the background or waits to be. */
export function GenerationBar() {
  const { running, group, current, done, total, error } = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const [left, setLeft] = useState(0);
  const drag = useDragBar('barPos');
  const cards = useBoundStore((s) => s.settings.ui.floatingCards);

  // While paused, how much waits.
  useEffect(() => {
    if (paused && !running) void countMissing().then(setLeft);
  }, [paused, running]);

  const waiting = paused && !running && left > 0;
  if (!running && !waiting && !error) return null;
  if (cards === 'hidden') return null;

  const percent = total ? Math.round((done / total) * 100) : 0;
  if (cards === 'minimized') return <Pill percent={percent} label={`${group || 'Background generation'}: ${current || (waiting ? 'paused' : '')}`} style={drag.style} />;
  return (
    <div
      className="generation-bar"
      role="status"
      aria-live="polite"
      style={drag.style}
    >
      <div
        className="generation-bar__head"
        {...drag.handle}
      >
        <GripHorizontal size={14} className="generation-bar__grip" aria-hidden />
        <span className="generation-bar__title">
          {waiting ? `Paused: ${left} left to make` : running ? `${group}: ${Math.min(done + 1, total)} of ${total}` : 'Background generation'}
        </span>
        {(running || waiting) && (
          <button
            className="btn btn--icon"
            aria-label={paused ? 'Continue making them' : 'Pause'}
            title={paused ? 'Continue with what is left' : 'Pause after the one being made now'}
            onClick={() => (paused ? resumeGeneration() : pauseGeneration())}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </button>
        )}
        <MinimizeButton />
      </div>
      {running && (
        <>
          <div className="progress" role="progressbar" aria-label={group} aria-valuenow={percent} aria-valuemax={100}>
            <div style={{ width: `${percent}%` }} />
          </div>
          <small className="muted">{paused ? `Stopping after ${current}` : current}</small>
        </>
      )}
      {error && <small className="error-text" title={error}>Last try failed: {error}</small>}
    </div>
  );
}

/** What the Studio is drawing, shown while the player is elsewhere. Clicking it goes to the Studio. */
export function StudioBar() {
  const tab = useBoundStore((s) => s.activeTab);
  const states = useBoundStore((s) => s.studioStates);
  const lora = useBoundStore((s) => s.settings.loraEnabled);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const characterId = useBoundStore((s) => s.studioCharacterId);
  const running = useBoundStore((s) => s.generation.running);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const drag = useDragBar('studioBarPos');
  const companions = useBoundStore((s) => s.companions);
  const cards = useBoundStore((s) => s.settings.ui.floatingCards);
  if (tab === 'studio' || cards === 'hidden') return null;
  // Only companions the player has, as in the Studio: a state left by one let go is not being drawn.
  const owned = new Set(Object.values(companions).map((c) => c.characterId));
  const drawing = Object.values(states).filter(
    (s) => owned.has(s.characterId) && resolvePersona(s.characterId, proceduralCharacters) && !hasBuiltInArt(s.characterId) && !s.errorMessage && (s.stage === 'design' || s.stage === 'training_set'),
  );
  // The one being looked at in the Studio first.
  const current = drawing.find((s) => s.characterId === characterId) ?? drawing[0];
  if (!current) return null;
  const name = resolvePersona(current.characterId, proceduralCharacters)?.displayName ?? 'A character';
  const goal = lora ? TRAINING_SET_SIZE : EMOTIONS.length;
  const done = current.trainingSetPaths.length;
  const what = current.stage === 'design' ? 'drawing her design' : lora ? `training image ${Math.min(done + 1, goal)} of ${goal}` : `emotion ${Math.min(done + 1, goal)} of ${goal}`;
  const percent = current.stage === 'design' ? 0 : Math.round((done / goal) * 100);
  // Under the other card, unless one of them was moved.
  const style = drag.style ?? (running ? { top: cards === 'minimized' ? 58 : 96 } : undefined);
  if (cards === 'minimized') return <Pill percent={percent} label={`Studio: ${name}, ${what}`} style={style} onOpen={() => setActiveTab('studio')} />;
  return (
    <div className="generation-bar generation-bar--studio" style={style}>
      <div className="generation-bar__head" {...drag.handle}>
        <GripHorizontal size={14} className="generation-bar__grip" aria-hidden />
        <span className="generation-bar__title">Studio: {name}</span>
        <button className="btn btn--icon" aria-label="Open the Studio" title="Open the Studio" onClick={() => setActiveTab('studio')}>
          <ExternalLink size={14} />
        </button>
        <MinimizeButton />
      </div>
      <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemax={100}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <small className="muted">
        {what}
        {drawing.length > 1 ? ` (+${drawing.length - 1} more)` : ''}
      </small>
    </div>
  );
}
