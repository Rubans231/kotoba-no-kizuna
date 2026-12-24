import { useState } from 'react';
import { DownloadCloud } from 'lucide-react';
import { formatBytes } from '../../../lib/models';
import { findRestore, restore } from '../../../lib/restore';
import type { RestorePlan } from '../../../lib/restore';

/** Settings > Models: download again whatever of the chosen setup is gone from disk. */
export function RestoreModels() {
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [state, setState] = useState<'idle' | 'checking' | 'checked' | 'restoring' | 'done'>('idle');
  const [step, setStep] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = async () => {
    setState('checking');
    setError(null);
    setResult(null);
    try {
      setPlan(await findRestore());
      setState('checked');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState('idle');
    }
  };
  const go = async () => {
    if (!plan) return;
    setState('restoring');
    const failed = await restore(plan, setStep);
    setResult(failed.length ? `Couldn't restore: ${failed.join(', ')}. Try again, or see Troubleshooting.` : 'Everything is back.');
    setState('done');
  };

  const bytes = plan?.models.reduce((sum, m) => sum + m.model.bytes, 0) ?? 0;
  const nothing = plan && plan.models.length === 0 && plan.unknown.length === 0 && !plan.art;
  return (
    <section className="card">
      <h3>
        <DownloadCloud size={16} style={{ verticalAlign: -2 }} /> Restore
      </h3>
      <p className="muted" style={{ marginBottom: 12 }}>
        Models deleted or moved? This finds what is missing of the setup you chose and downloads it again, and checks character art (ComfyUI, its models and SAM2).
      </p>
      {state === 'checked' && plan && (
        <div style={{ marginBottom: 12 }}>
          {nothing && <p>Every model you chose is there.</p>}
          {plan.models.length > 0 && (
            <p>
              Missing: {plan.models.map((m) => m.model.name).join(', ')} ({formatBytes(bytes)}).
            </p>
          )}
          {plan.unknown.map((u) => (
            <p key={u.engine} className="error-text">
              Your own {u.engine} model is gone ({u.path}). It isn't one the app can download: put it back, or choose another above.
            </p>
          ))}
          {plan.art && <p className="muted">Character art will be checked, and anything missing downloaded.</p>}
        </div>
      )}
      {state === 'restoring' && <p className="muted">{step}</p>}
      {result && <p>{result}</p>}
      {error && <p className="error-text">{error}</p>}
      <div className="row">
        {state === 'checked' && plan && !nothing ? (
          <button className="btn btn--primary" onClick={() => void go()}>
            Restore{plan.models.length ? ` (${formatBytes(bytes)})` : ''}
          </button>
        ) : (
          <button className="btn" disabled={state === 'checking' || state === 'restoring'} onClick={() => void check()}>
            {state === 'checking' ? 'Looking...' : 'Look for missing models'}
          </button>
        )}
      </div>
    </section>
  );
}
