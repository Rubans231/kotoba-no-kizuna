import { useState } from 'react';
import { Cpu, HardDrive, MemoryStick, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Preset, Scan, Tier } from '../../core/types/models';
import { applyPreset, catalogModel, formatBytes, presetBytes, scanHardware } from '../../lib/models';
import { changeSettings } from '../../lib/settings';
import { Modal } from '../shell/Modal';
import { DownloadList } from './DownloadList';
import './setup.css';

const TIER_NAMES: Record<Tier, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
const TIER_HINTS: Record<Tier, string> = {
  low: 'Runs on the processor. Slower replies, simpler voices.',
  medium: 'A graphics card with 6 to 8 GB. The model the app was tuned with.',
  high: 'A card with 12 GB. A larger model, and character art.',
  ultra: 'A card with 16 GB or more. The best replies and voices.',
};

function finish(): void {
  changeSettings({ setupDone: true });
}

function HardwareSummary({ scan }: { scan: Scan }) {
  const { gpus, memoryMb, threads, diskFreeMb } = scan.hardware;
  const gib = (mb: number) => `${(mb / 1024).toFixed(mb < 10_240 ? 1 : 0)} GB`;
  return (
    <ul className="setup__hardware">
      <li>
        <Cpu size={15} />
        {gpus.length > 0 ? gpus.map((gpu) => `${gpu.name}, ${gib(gpu.memoryMb)}${gpu.unified ? ' shared' : ''}`).join('; ') : `No graphics card found, ${threads} processor threads`}
      </li>
      <li>
        <MemoryStick size={15} /> {gib(memoryMb)} of memory
      </li>
      {diskFreeMb !== null && (
        <li>
          <HardDrive size={15} /> {gib(diskFreeMb)} free for models
        </li>
      )}
    </ul>
  );
}

function PresetCard({ preset, chosen, recommended, art, onChoose }: { preset: Preset; chosen: boolean; recommended: boolean; art: boolean; onChoose: () => void }) {
  const names = [preset.llm, preset.voice, preset.hearing].map((id) => catalogModel(id)?.name ?? id);
  return (
    <button type="button" className="setup__preset" aria-pressed={chosen} onClick={onChoose}>
      <strong>
        {TIER_NAMES[preset.tier]}
        {recommended && (
          <span className="pill pill--new">
            <Sparkles size={11} /> For this computer
          </span>
        )}
      </strong>
      <small>{TIER_HINTS[preset.tier]}</small>
      <ul>
        {names.map((name) => (
          <li key={name}>{name}</li>
        ))}
        {art && <li>ComfyUI and the Anima models</li>}
      </ul>
      <span className="muted">{formatBytes(presetBytes(preset, art))} to download</span>
    </button>
  );
}

/** First run: find out what the computer can take, and download models that suit it. */
export function SetupWizard() {
  const catalog = useBoundStore((s) => s.catalog);
  const setupInfo = useBoundStore((s) => s.setupInfo);
  const [scan, setScan] = useState<Scan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [tier, setTier] = useState<Tier | null>(null);
  const [art, setArt] = useState<boolean | null>(null);
  const [started, setStarted] = useState<Preset | null>(null);
  if (!catalog || !setupInfo) return null;

  const preset = catalog.presets.find((p) => p.tier === tier) ?? null;
  // Art needs the uv that only the complete edition ships.
  const canInstallArt = setupInfo.complete && !setupInfo.comfyuiInstalled;
  const withArt = canInstallArt && (art ?? preset?.art ?? false);

  const runScan = async () => {
    setScanning(true);
    try {
      const found = await scanHardware();
      setScan(found);
      setTier(found.recommended);
    } finally {
      setScanning(false);
    }
  };
  const start = () => {
    if (!preset) return;
    setStarted(preset);
    void applyPreset(preset, { install: withArt, gpu: scan?.comfyuiGpu ?? 'cpu' });
  };

  return (
    <Modal label="Set up" onClose={() => started && finish()}>
      <div className="setup">
        <h2>Welcome to Kotoba no Kizuna</h2>
        {started ? (
          <>
            <p>The models are downloading. You can start using the app; each part works once its model is there.</p>
            <DownloadList preset={started} />
            <div className="row row--end">
              <button className="btn btn--primary" onClick={finish}>
                Continue in the background
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Everything runs on this computer: a language model for the conversations, voices, and speech recognition
              {setupInfo.complete ? ', and optionally character art' : ''}. Choose models that suit it, like the graphics settings of a game. You can
              change them any time in Settings &gt; Models.
            </p>
            {!scan && (
              <div className="row">
                <button className="btn btn--primary" disabled={scanning} onClick={() => void runScan()}>
                  {scanning ? 'Looking at this computer...' : 'Scan this computer'}
                </button>
                <button className="btn" onClick={() => setTier('medium')}>
                  Choose myself
                </button>
              </div>
            )}
            {scan && <HardwareSummary scan={scan} />}
            {(scan || tier) && (
              <div className="setup__presets">
                {catalog.presets.map((p) => (
                  <PresetCard
                    key={p.tier}
                    preset={p}
                    chosen={p.tier === tier}
                    recommended={p.tier === scan?.recommended}
                    art={canInstallArt && (p.tier === tier ? withArt : p.art)}
                    onChoose={() => {
                      setTier(p.tier);
                      setArt(null);
                    }}
                  />
                ))}
              </div>
            )}
            {preset && canInstallArt && (
              <label className="setting">
                <span>
                  Character art
                  <small>Installs ComfyUI with the Anima models (about 15 GB, 20 to 60 minutes). Needs a graphics card with 8 GB or more.</small>
                </span>
                <input type="checkbox" checked={withArt} onChange={(e) => setArt(e.target.checked)} />
              </label>
            )}
            <div className="row row--between setup__actions">
              <button className="btn btn--ghost" onClick={finish} title="For servers you run yourself, or models you put in the models folder">
                Skip, I have my own
              </button>
              <button className="btn btn--primary" disabled={!preset} onClick={start}>
                {preset ? `Download ${formatBytes(presetBytes(preset, withArt))}` : 'Choose a preset'}
              </button>
            </div>
            <p className="muted">
              Models come from Hugging Face, each checked against its fingerprint (SHA-256). Or put your own .gguf files in {setupInfo.modelsDir}.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
