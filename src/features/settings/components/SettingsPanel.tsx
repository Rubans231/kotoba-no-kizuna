import { useState } from 'react';
import { resetDatabase } from '../../../lib/db';
import { pauseLoraTraining, setLoraEnabled } from '../../../lib/loraTraining';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { GeneralSettings, PomodoroSettings, StudyDefaults } from './StudySettings';
import { ChatViewOptions, NetworkOptions } from './ChatSettings';
import { EngineOptions } from './EngineSettings';
import { ModelOptions } from './ModelSettings';
import { Toggle } from './Toggle';
import { TrainingControls } from './TrainingControls';
import { VoiceOptions } from './VoiceSettings';
import '../../../panels.css';

function CharacterArtSettings() {
  const loraEnabled = useBoundStore((s) => s.settings.loraEnabled);
  return (
    <section className="card">
      <h3>Character art</h3>
      <label className="row" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={loraEnabled} onChange={(e) => void setLoraEnabled(e.target.checked)} />
        Train a LoRA for each generated companion (experimental)
      </label>
      <p className="muted" style={{ margin: '8px 0 12px' }}>
        Only for companions from the Random banner. Off: they are drawn from their reference images. On: each one also gets
        hours of training on the GPU, and is drawn from the result once it is done. Pausing, turning this off and closing the app all keep the progress.
      </p>
      <TrainingControls />
    </section>
  );
}

function InterfaceSettings() {
  const { notifications, commissionsIn } = useBoundStore((s) => s.settings);
  return (
    <section className="card">
      <h3>Interface</h3>
      <Toggle
        label="Notifications"
        hint="Finished commissions, replies in other chats, new pictures and the like, in the corner for a few seconds. Errors always show."
        checked={notifications}
        onChange={(checked) => changeSettings({ notifications: checked })}
      />
      <label className="setting">
        <span>Commissions</span>
        <select className="field" value={commissionsIn} onChange={(e) => changeSettings({ commissionsIn: e.target.value as 'chat' | 'page' })}>
          <option value="chat">A popup in the chat</option>
          <option value="page">A page in the sidebar, under More</option>
        </select>
      </label>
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
        Starts over with an empty database: decks, cards, companions, chats, gems and settings. The current one is kept as a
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

const SECTIONS = ['Study', 'Timer', 'Chat', 'Voices', 'Network', 'Companions', 'Models', 'Engines', 'App'] as const;

export function SettingsPanel() {
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('Study');
  return (
    <div className="panel panel--narrow">
      <h2>Settings</h2>
      <div className="segmented" style={{ margin: '12px 0 16px' }}>
        {SECTIONS.map((name) => (
          <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
            {name}
          </button>
        ))}
      </div>
      {section === 'Study' && <StudyDefaults />}
      {section === 'Timer' && <PomodoroSettings />}
      {section === 'Chat' && <ChatViewOptions />}
      {section === 'Voices' && <VoiceOptions />}
      {section === 'Network' && <NetworkOptions />}
      {section === 'Companions' && <CharacterArtSettings />}
      {section === 'Models' && <ModelOptions />}
      {section === 'Engines' && <EngineOptions />}
      {section === 'App' && (
        <>
          <GeneralSettings />
          <InterfaceSettings />
          <ResetProgress />
        </>
      )}
    </div>
  );
}
