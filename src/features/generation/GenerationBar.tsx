import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { GripHorizontal, Pause, Play } from 'lucide-react';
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

/** Top right, while something is made in the background or waits to be. */
export function GenerationBar() {
  const { running, group, current, done, total, error } = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const [left, setLeft] = useState(0);
  const saved = useBoundStore((s) => s.settings.ui.barPos);
  const [moving, setMoving] = useState<Pos | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const pos = moving ?? saved;

  // While paused, how much waits.
  useEffect(() => {
    if (paused && !running) void countMissing().then(setLeft);
  }, [paused, running]);

  const waiting = paused && !running && left > 0;
  if (!running && !waiting && !error) return null;

  // Held by its handle, which covers the title: the buttons keep their clicks.
  const clamp = (p: Pos, box: HTMLElement): Pos => ({
    x: Math.min(Math.max(0, p.x), window.innerWidth - box.offsetWidth),
    y: Math.min(Math.max(0, p.y), window.innerHeight - box.offsetHeight),
  });
  const onDown = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    grab.current = { dx: e.clientX - box.left, dy: e.clientY - box.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (!grab.current) return;
    setMoving(clamp({ x: e.clientX - grab.current.dx, y: e.clientY - grab.current.dy }, e.currentTarget.parentElement!));
  };
  const onUp = () => {
    grab.current = null;
    if (moving) changeUi({ barPos: moving });
    setMoving(null);
  };

  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div
      className="generation-bar"
      role="status"
      aria-live="polite"
      style={pos ? { left: `min(${pos.x}px, calc(100vw - 290px))`, top: `min(${pos.y}px, calc(100vh - 60px))`, right: 'auto' } : undefined}
    >
      <div
        className="generation-bar__head"
        title="Drag to move; double-click to put it back"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => changeUi({ barPos: null })}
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
  if (tab === 'studio') return null;
  const drawing = Object.values(states).filter((s) => !s.errorMessage && (s.stage === 'design' || s.stage === 'training_set'));
  // The one being looked at in the Studio first.
  const current = drawing.find((s) => s.characterId === characterId) ?? drawing[0];
  if (!current) return null;
  const name = proceduralCharacters[current.characterId]?.displayName ?? 'A character';
  const goal = lora ? TRAINING_SET_SIZE : EMOTIONS.length;
  const done = current.trainingSetPaths.length;
  const what = current.stage === 'design' ? 'drawing her design' : lora ? `training image ${Math.min(done + 1, goal)} of ${goal}` : `emotion ${Math.min(done + 1, goal)} of ${goal}`;
  const percent = current.stage === 'design' ? 0 : Math.round((done / goal) * 100);
  return (
    <button
      className="generation-bar generation-bar--studio"
      style={running ? { top: 96 } : undefined}
      onClick={() => setActiveTab('studio')}
      title="Open the Studio"
    >
      <span className="generation-bar__title">Studio: {name}</span>
      <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemax={100}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <small className="muted">
        {what}
        {drawing.length > 1 ? ` (+${drawing.length - 1} more)` : ''}
      </small>
    </button>
  );
}
