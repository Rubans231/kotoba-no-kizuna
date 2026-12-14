import { useEffect } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { EngineName, EngineStatus } from '../../../core/types/engine';
import { changeEngineSettings, refreshEngines, stopEngine } from '../../../lib/engines';
import { NumberInput } from './NumberInput';
import '../../../panels.css';

const ENGINES: { engine: EngineName; name: string; use: string }[] = [
  { engine: 'llm', name: 'Language model', use: 'Chats, explanations and new cards.' },
  { engine: 'comfy', name: 'ComfyUI', use: 'Draws companions, scenes and training images.' },
  { engine: 'voice', name: 'Voices', use: 'Speaks messages and cards.' },
];

function describe(status: EngineStatus | undefined): string {
  switch (status?.state) {
    case 'running':
      return status.busy ? 'Working' : 'Ready';
    case 'starting':
      return 'Starting';
    case 'external':
      return 'Running, started by you';
    default:
      if (status?.problem) return 'Not set up';
      return status?.busy ? 'Waiting for room on the graphics card' : 'Off';
  }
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
      <label className="setting">
        <span>
          Start and stop them as needed
          <small>
            Each starts when something needs it and stops after a while without work, or when another one needs the memory. Off: the app only
            uses what you start yourself. It never stops something you started.
          </small>
        </span>
        <input type="checkbox" checked={manage} onChange={(e) => changeEngineSettings({ manage: e.target.checked })} />
      </label>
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
                  onChange={(minutes) => changeEngineSettings({ idleMinutes: { ...idleMinutes, [engine]: minutes } })}
                />
                min
              </label>
            </span>
          </div>
        );
      })}
    </section>
  );
}
