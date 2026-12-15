import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { countMissing, pauseGeneration, resumeGeneration } from '../../lib/generation/queue';
import './generation.css';

/** Top right, while something is made in the background or waits to be. */
export function GenerationBar() {
  const { running, group, current, done, total, error } = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const [left, setLeft] = useState(0);

  // While paused, how much waits.
  useEffect(() => {
    if (paused && !running) void countMissing().then(setLeft);
  }, [paused, running]);

  const waiting = paused && !running && left > 0;
  if (!running && !waiting && !error) return null;

  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="generation-bar" role="status" aria-live="polite">
      <div className="generation-bar__head">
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
