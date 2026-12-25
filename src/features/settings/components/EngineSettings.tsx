import { useEffect, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { CardMemory, EngineName, EngineStatus } from '../../../core/types/engine';
import { graphicsMemory } from '../../../lib/vram';
import { changeEngineSettings, refreshEngines, stopEngine } from '../../../lib/engines';
import { NumberInput } from './NumberInput';
import { Toggle } from './Toggle';
import '../../../panels.css';

const ENGINES: { engine: EngineName; name: string; use: string }[] = [
  { engine: 'llm', name: 'Language model', use: 'Chats, explanations and new cards.' },
  { engine: 'comfy', name: 'ComfyUI', use: 'Draws companions, scenes and training images.' },
  { engine: 'voice', name: 'Voices', use: 'Speaks messages and cards.' },
  { engine: 'hearing', name: 'Speech recognition', use: 'Writes down what you say into the microphone.' },
];

function describe(status: EngineStatus | undefined): string {
  switch (status?.state) {
    case 'running': {
      const doing = status.busy ? 'Working' : 'Ready';
      if (status.placement === 'partial') return `${doing}, split: ${status.gpuLayers} of ${status.layers} layers on the graphics card, the rest on the processor (slower)`;
      if (status.placement === 'cpu') return `${doing}, on the processor (much slower)`;
      return `${doing}, on the graphics card`;
    }
    case 'starting':
      return 'Starting';
    case 'external':
      return 'Running, started by you';
    default:
      if (status?.problem) return 'Not set up';
      return status?.busy ? 'Waiting for room on the graphics card' : 'Off';
  }
}

/** The graphics card's memory: what each engine on it takes, and what is free. Asked again every few seconds. */
function CardMemoryBar({ engines }: { engines: Partial<Record<EngineName, EngineStatus>> }) {
  const [card, setCard] = useState<CardMemory | null>(null);
  useEffect(() => {
    let live = true;
    const ask = () => void graphicsMemory().then((memory) => live && setCard(memory));
    ask();
    const timer = window.setInterval(ask, 3000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);
  if (!card) return <p className="muted">The graphics card's memory can't be told here (it needs NVIDIA's tools), so models aren't split between the card and the processor.</p>;
  const on = ENGINES.flatMap(({ engine, name }) => {
    const s = engines[engine];
    if (!s || s.state !== 'running' || s.placement === 'cpu' || !s.memoryMb) return [];
    const mb = s.placement === 'partial' && s.layers ? (s.memoryMb * (s.gpuLayers ?? 0)) / s.layers : s.memoryMb;
    return [{ engine, name, mb }];
  });
  const used = card.totalMb - card.freeMb;
  const gb = (mb: number) => `${(mb / 1024).toFixed(1)} GB`;
  return (
    <div className="vram">
      <div className="vram__bar" role="img" aria-label={`Graphics memory: ${gb(used)} of ${gb(card.totalMb)} used`}>
        {on.map(({ engine, mb }) => (
          <span key={engine} className={`vram__part vram__part--${engine}`} style={{ width: `${Math.min(100, (mb / card.totalMb) * 100)}%` }} />
        ))}
      </div>
      <small className="muted">
        {gb(used)} of {gb(card.totalMb)} used{on.length > 0 && `: ${on.map(({ name, mb }) => `${name} about ${gb(mb)}`).join(', ')}`}. The rest is other programs and the screen.
      </small>
    </div>
  );
}

export function EngineOptions() {
  const { manage, idleMinutes } = useBoundStore((s) => s.settings.engines);
  const engines = useBoundStore((s) => s.engines);
  useEffect(() => {
    void refreshEngines();
  }, []);

  return (
    <section className="card">
      <h3>Engines</h3>
      <Toggle
        label="Start and stop them as needed"
        hint="Each starts when something needs it and stops after a while without work, or when another one needs the memory. Off: the app only uses what you start yourself. It never stops something you started."
        checked={manage}
        onChange={(checked) => void changeEngineSettings({ manage: checked })}
      />
      <CardMemoryBar engines={engines} />
      {ENGINES.map(({ engine, name, use }) => {
        const status = engines[engine];
        return (
          <div key={engine} className="setting">
            <span>
              {name}: {describe(status)}
              <small>{use}</small>
              {status?.problem && status.state !== 'external' && <small className="setting__problem">{status.problem} Until then, start it yourself.</small>}
            </span>
            <span className="row row--end">
              {status?.state === 'running' && (
                <button className="btn btn--small" disabled={status.busy} onClick={() => stopEngine(engine)}>
                  Stop now
                </button>
              )}
              <label className="setting__minutes">
                <NumberInput
                  label={`${name}: minutes without work before it stops`}
                  value={idleMinutes[engine]}
                  min={1}
                  max={240}
                  onChange={(minutes) => void changeEngineSettings({ idleMinutes: { ...idleMinutes, [engine]: minutes } })}
                />
                min idle
              </label>
            </span>
          </div>
        );
      })}
    </section>
  );
}
