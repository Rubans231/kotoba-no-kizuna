import { useState } from 'react';
import { resetDatabase } from '../../../lib/db';
import { pauseLoraTraining, setLoraEnabled } from '../../../lib/loraTraining';
import { useBoundStore } from '../../../store/useBoundStore';
import { TrainingControls } from './TrainingControls';
import '../../../panels.css';

function CharacterArtSettings() {
  const loraEnabled = useBoundStore((s) => s.settings.loraEnabled);
  return (
    <section className="card">
      <h3>Character art</h3>
      <label className="row" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={loraEnabled} onChange={(e) => void setLoraEnabled(e.target.checked)} />
        Train a LoRA for each companion (experimental)
      </label>
      <p className="muted" style={{ margin: '8px 0 12px' }}>
        Off: companions are drawn from their reference images. On: each one also gets hours of training on the GPU, and
        is drawn from the result once it is done. Pausing, turning this off and closing the app all keep the progress.
      </p>
      <TrainingControls />
    </section>
  );
}

function ResetProgress() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = async () => {
    setBusy(true);
    setError(null);
    try {
      await pauseLoraTraining();
      await resetDatabase();
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h3>Reset all progress</h3>
      <p className="muted" style={{ marginBottom: 12 }}>
        Starts over with an empty database: companions, chats, reviews, gems and settings. The current one is kept as a
        dated backup in the same folder. Image and LoRA files stay on disk.
      </p>
      {confirming ? (
        <div className="row">
          <button className="btn btn--danger" onClick={reset} disabled={busy}>
            {busy ? 'Resetting...' : 'Yes, start over'}
          </button>
          <button className="btn" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </button>
        </div>
      ) : (
        <button className="btn btn--danger" onClick={() => setConfirming(true)}>
          Reset database...
        </button>
      )}
      {error && <p className="error-text" style={{ marginTop: 8 }}>Reset failed, restart the app before trying again: {error}</p>}
    </section>
  );
}

export function SettingsPanel() {
  return (
    <div className="panel">
      <h2>Settings</h2>
      <CharacterArtSettings />
      <ResetProgress />
    </div>
  );
}
