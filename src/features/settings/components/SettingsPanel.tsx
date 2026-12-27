import { useState } from 'react';
import { resetDatabase } from '../../../lib/db';
import { pauseLoraTraining, setLoraEnabled } from '../../../lib/loraTraining';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { GeneralSettings, PomodoroSettings, StudyDefaults } from './StudySettings';
import { ChatViewOptions, NetworkOptions } from './ChatSettings';
import { EngineOptions } from './EngineSettings';
import { FavouriteSettings } from '../../favourite/Favourite';
import { ModelOptions } from './ModelSettings';
import { Toggle } from './Toggle';
import { AppearanceSettings } from './AppearanceSettings';
import { LayoutSettings } from './LayoutSettings';
import { KeySettings } from './KeySettings';
import { StorageSettings } from './StorageSettings';
import { TrainingControls } from './TrainingControls';
import { VideoOptions } from './VideoSettings';
import { LanguageSettings } from './LanguageSettings';
import { useT } from '../../../lib/i18n';
import { VoiceOptions } from './VoiceSettings';
import '../../../panels.css';

/** Who comes from the banners and the shop. */
function WhoSettings() {
  const men = Math.round(useBoundStore((s) => s.settings.maleShare) * 100);
  const said = men === 0 ? 'Only women' : men === 100 ? 'Only men' : `${100 - men}% women, ${men}% men`;
  return (
    <section className="card">
      <h3>New companions</h3>
      <label className="row" style={{ gap: 12 }}>
        <span>Women</span>
        <input type="range" min={0} max={100} step={5} value={men} aria-label="How many new companions are men" aria-valuetext={said} onChange={(e) => changeSettings({ maleShare: Number(e.target.value) / 100 })} style={{ flex: 1 }} />
        <span>Men</span>
        <strong style={{ minWidth: '13em', textAlign: 'right' }}>{said}</strong>
      </label>
      <p className="muted" style={{ margin: '8px 0 0' }}>
        For the companions invented for you: the Random and seasonal banners, and the shop. Each is a roll of the dice, so it evens out over several. A few are made ahead, so a change shows after those; at either
        end it holds at once. Companions you have stay as they are.
      </p>
    </section>
  );
}

function CharacterArtSettings() {
  const loraEnabled = useBoundStore((s) => s.settings.loraEnabled);
  const autoStudio = useBoundStore((s) => s.settings.autoStudio);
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
      <Toggle
        label="Create characters automatically"
        hint="New characters are approved as soon as they are drawn: no design review, no image review. Off, you look at each one first. You can still redo any of them afterwards in the Studio tab."
        checked={autoStudio}
        onChange={(checked) => changeSettings({ autoStudio: checked })}
      />
      <TrainingControls />
    </section>
  );
}

function InterfaceSettings() {
  const t = useT();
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
      <button className="btn" onClick={() => { useBoundStore.getState().setTourStep(0); useBoundStore.getState().setTourOpen(true); }}>{t('tour.start')}</button>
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

const SECTIONS = ['Study', 'Timer', 'Chat', 'Voices', 'Network', 'Companions', 'Models', 'Engines', 'Language', 'Appearance', 'Layout', 'Keys', 'Storage', 'App'] as const;

export function SettingsPanel() {
  const section = useBoundStore((s) => s.settingsSection) as (typeof SECTIONS)[number];
  const setSection = useBoundStore((s) => s.setSettingsSection);
  const t = useT();
  return (
    <div className="panel panel--narrow">
      <h2>{t('settings.title')}</h2>
      <div className="segmented" style={{ margin: '12px 0 16px' }}>
        {SECTIONS.map((name) => (
          <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
            {name === 'Language' ? t('settings.language') : name}
          </button>
        ))}
      </div>
      {section === 'Study' && <StudyDefaults />}
      {section === 'Timer' && <PomodoroSettings />}
      {section === 'Chat' && <ChatViewOptions />}
      {section === 'Voices' && <VoiceOptions />}
      {section === 'Network' && <NetworkOptions />}
      {section === 'Companions' && (
        <>
          <FavouriteSettings />
          <WhoSettings />
          <CharacterArtSettings />
        </>
      )}
      {section === 'Models' && (
        <>
          <ModelOptions />
          <VideoOptions />
        </>
      )}
      {section === 'Engines' && <EngineOptions />}
      {section === 'Language' && <LanguageSettings />}
      {section === 'Appearance' && <AppearanceSettings />}
      {section === 'Layout' && <LayoutSettings />}
      {section === 'Keys' && <KeySettings />}
      {section === 'Storage' && <StorageSettings />}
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
