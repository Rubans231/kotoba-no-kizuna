import { useEffect, useRef, useState } from 'react';
import { Wrench } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { autoFixOn, fixFor, runFix, setAutoFix } from '../../lib/recover';

/**
 * Under an error the app knows how to fix: a button that fixes it and then
 * calls `retry`, with its progress, and a box to let it happen by itself next
 * time. Nothing when the error has no known fix.
 */
export function FixButton({ error, retry }: { error: string | null | undefined; retry: () => void }) {
  const fix = fixFor(error);
  const autoFix = useBoundStore((s) => s.settings.autoFix);
  const progress = useBoundStore((s) => (fix ? s.downloads[fix.id] : undefined));
  const [state, setState] = useState<'idle' | 'running' | 'failed'>('idle');
  const [failure, setFailure] = useState<string | null>(null);
  const tried = useRef(false);

  const go = async () => {
    if (!fix) return;
    setState('running');
    setFailure(null);
    try {
      await runFix(fix);
      setState('idle');
      retry();
    } catch (err) {
      setState('failed');
      setFailure(err instanceof Error ? err.message : String(err));
    }
  };

  // Allowed to fix it alone: once per error shown.
  useEffect(() => {
    if (fix && autoFixOn() && !tried.current) {
      tried.current = true;
      void go();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix?.id]);

  if (!fix) return null;
  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  return (
    <div className="fix">
      <p className="muted fix__explain">{fix.explain}</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <button className="btn btn--primary" disabled={state === 'running'} onClick={() => void go()}>
          <Wrench size={14} /> {state === 'running' ? `Fixing${percent !== null ? ` (${percent}%)` : '...'}` : fix.action}
        </button>
        <label className="row" style={{ gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={autoFix} onChange={(e) => setAutoFix(e.target.checked)} />
          <small>Fix problems like this by itself from now on</small>
        </label>
      </div>
      {state === 'running' && percent !== null && (
        <div className="fix__bar" aria-label={`${percent}% downloaded`}>
          <i style={{ width: `${percent}%` }} />
        </div>
      )}
      {failure && <p className="error-text">{failure}</p>}
    </div>
  );
}
