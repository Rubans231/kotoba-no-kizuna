import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { followEvent } from './backendEvents';
import type { EngineName } from '../core/types/engine';
import type { Catalog, CatalogModel, FoundModel, Preset, Scan, SetupInfo } from '../core/types/models';
import { changeEngineSettings, stopEngine } from './engines';
import { notify } from './notify';
import { changeSettings } from './settings';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The catalog, the edition and the models on disk. Call once at startup. */
export async function followSetup(): Promise<void> {
  const { setSetupData, patchDownload, setComfyInstall } = useBoundStore.getState();
  await followEvent<{ id: string; done: number; total: number }>('download-progress', ({ id, done, total }) => patchDownload(id, { done, total }));
  await followEvent<string>('comfyui-install', (line) =>
    setComfyInstall((before) => before && { ...before, lines: [...before.lines.slice(-199), line] }),
  );
  const [catalog, setupInfo] = await Promise.all([invoke<Catalog>('model_catalog'), invoke<SetupInfo>('setup_info')]);
  setSetupData({ catalog, setupInfo });
  await refreshModels();
}

export async function refreshModels(): Promise<void> {
  useBoundStore.getState().setFoundModels(await invoke<FoundModel[]>('find_models'));
}

export const scanHardware = () => invoke<Scan>('scan_hardware');

export function catalogModel(id: string): CatalogModel | undefined {
  return useBoundStore.getState().catalog?.models.find((m) => m.id === id);
}

/** Bytes a preset downloads, with the art if it is to be installed. */
export function presetBytes(preset: Preset, art: boolean): number {
  const models = [preset.llm, preset.voice, preset.hearing].map((id) => catalogModel(id)?.bytes ?? 0);
  return models.reduce((sum, bytes) => sum + bytes, 0) + (art ? (useBoundStore.getState().catalog?.artBytes ?? 0) : 0);
}

export function formatBytes(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

/** Runs `engine` with the model at `path`, or one it finds if none. A running engine restarts with it. */
export function chooseModel(engine: EngineName, path: string | undefined): void {
  const { settings, engines } = useBoundStore.getState();
  const models = { ...settings.engines.models };
  if (path) models[engine] = path;
  else delete models[engine];
  void changeEngineSettings({ models });
  if (engines[engine]?.state === 'running') stopEngine(engine);
}

/** Downloads a model of the catalog and returns where it is, or null if it failed. */
export async function downloadModel(model: CatalogModel): Promise<string | null> {
  const { patchDownload } = useBoundStore.getState();
  patchDownload(model.id, { done: 0, total: model.bytes, error: null, finished: false });
  try {
    const path = await invoke<string>('download_model', { id: model.id });
    patchDownload(model.id, { done: model.bytes, finished: true });
    await refreshModels();
    return path;
  } catch (err) {
    patchDownload(model.id, { error: errorText(err) });
    return null;
  }
}

export function cancelDownload(id: string): void {
  void invoke('cancel_download', { id });
}

/** Downloads the models of a preset, one after the other, and uses each once it is there. */
export async function applyPreset(preset: Preset, art: { install: boolean; gpu: string }): Promise<void> {
  void changeEngineSettings({ context: preset.context });
  // Remembered, so that Restore can get it all back.
  changeSettings({ setupChoice: { tier: preset.tier, art: art.install, gpu: art.gpu } });
  const wanted: [EngineName, string][] = [
    ['llm', preset.llm],
    ['voice', preset.voice],
    ['hearing', preset.hearing],
  ];
  let failed = false;
  for (const [engine, id] of wanted) {
    const model = catalogModel(id);
    const path = model && (await downloadModel(model));
    if (path) chooseModel(engine, path);
    else failed = true;
  }
  if (failed) notify({ id: 'setup', kind: 'error', title: 'Some downloads failed', text: 'Try them again in Settings > Models.' });
  if (art.install) await installComfyui(art.gpu);
}

/** Installs ComfyUI and the art models into the data folder. Takes long; it can be left running. */
export async function installComfyui(gpu: string): Promise<void> {
  const { setComfyInstall } = useBoundStore.getState();
  setComfyInstall(() => ({ running: true, lines: [], error: null, finished: false }));
  try {
    await invoke('install_comfyui', { gpu });
    setComfyInstall((before) => before && { ...before, running: false, finished: true });
    const setupInfo = await invoke<SetupInfo>('setup_info');
    useBoundStore.setState({ setupInfo });
    notify({ id: 'comfyui-install', kind: 'done', title: 'Character art is ready', text: 'ComfyUI is installed.' });
  } catch (err) {
    setComfyInstall((before) => before && { ...before, running: false, error: errorText(err) });
  }
}

export function cancelComfyuiInstall(): void {
  void invoke('cancel_comfyui_install');
}
