import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useBoundStore } from '../store/useBoundStore';
import type { EngineName, EngineSettings, EngineStatus } from '../core/types/engine';
import { isTrainingActive } from './gpuGate';
import { changeSettings } from './settings';

/** Tells the backend what it may start, and keeps the store up to date. Call once at startup. */
export async function followEngines(settings: EngineSettings): Promise<void> {
  await listen<EngineStatus[]>('engine-status', ({ payload }) => useBoundStore.getState().setEngines(payload));
  await invoke('configure_engines', { config: settings });
  await refreshEngines();
}

/** Resolves once the backend has them. */
export function changeEngineSettings(patch: Partial<EngineSettings>): Promise<void> {
  const engines = { ...useBoundStore.getState().settings.engines, ...patch };
  changeSettings({ engines });
  return invoke('configure_engines', { config: engines });
}

/** Also finds out about engines that the player started or stopped. */
export async function refreshEngines(): Promise<void> {
  useBoundStore.getState().setEngines(await invoke<EngineStatus[]>('engine_status'));
}

/**
 * Starts an engine ahead of its first use. Not worth it while LoRA training has
 * the GPU, when it would only take memory. Errors show up on real use.
 */
export function warmUp(engine: EngineName): void {
  if (isTrainingActive()) return;
  invoke('warm_up_engine', { engine }).catch(() => {});
}

export function stopEngine(engine: EngineName): void {
  void invoke('stop_engine', { engine });
}
