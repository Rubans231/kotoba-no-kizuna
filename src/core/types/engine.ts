/** The programs that do the heavy work (src-tauri/src/engines/). */
export type EngineName = 'llm' | 'comfy' | 'voice' | 'hearing';

export interface EngineStatus {
  engine: EngineName;
  /** external: running, but not started by the app, which therefore never stops it. */
  state: 'stopped' | 'starting' | 'running' | 'external';
  busy: boolean;
  /** Why the app can't start it, if so. */
  problem: string | null;
}

export interface EngineSettings {
  /** Start and stop them as needed. Off: only use what is running. */
  manage: boolean;
  /** How long each stays without work. */
  idleMinutes: Record<EngineName, number>;
}
