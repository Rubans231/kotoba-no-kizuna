import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { EngineName } from '../core/types/engine';
import type { Catalog, CatalogModel } from '../core/types/models';
import { chooseModel, downloadModel, installComfyui } from './models';

/**
 * Settings > Models > Restore: gets back every model of the setup the player
 * chose that is no longer on disk. A model chosen by hand is found again in the
 * catalog by its file name; an engine with nothing chosen gets the preset's.
 * Character art (ComfyUI and its models, and SAM2) is checked again if it was
 * chosen: its installer continues where it stopped and skips what is there.
 */

export interface RestorePlan {
  /** Models to download again, and the engine each is for. */
  models: { engine: EngineName; model: CatalogModel }[];
  /** Chosen models that are gone and aren't in the catalog: only the player can bring those back. */
  unknown: { engine: EngineName; path: string }[];
  /** ComfyUI and SAM2 to check again, with the kind of graphics card to install for. */
  art: { gpu: string } | null;
}

const ENGINES = ['llm', 'voice', 'hearing'] as const satisfies readonly EngineName[];
const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** What to restore, given what is chosen and which of those files are gone. Pure. */
export function planRestore(
  chosen: Partial<Record<EngineName, string>>,
  choice: { tier: string; art: boolean; gpu: string } | null,
  catalog: Catalog,
  gone: Set<string>,
  comfyuiInstalled: boolean,
): RestorePlan {
  const plan: RestorePlan = { models: [], unknown: [], art: null };
  const preset = choice ? catalog.presets.find((p) => p.tier === choice.tier) : undefined;
  for (const engine of ENGINES) {
    const path = chosen[engine];
    if (path) {
      if (!gone.has(path)) continue;
      const model = catalog.models.find((m) => m.engine === engine && m.file === fileName(path));
      if (model) plan.models.push({ engine, model });
      else plan.unknown.push({ engine, path });
    } else if (preset) {
      // Nothing chosen: what the preset brought.
      const model = catalog.models.find((m) => m.id === preset[engine]);
      if (model) plan.models.push({ engine, model });
    }
  }
  if (choice?.art) plan.art = { gpu: choice.gpu };
  else if (comfyuiInstalled) plan.art = { gpu: choice?.gpu ?? 'cpu' };
  return plan;
}

export async function findRestore(): Promise<RestorePlan> {
  const { settings, catalog, setupInfo } = useBoundStore.getState();
  if (!catalog) throw new Error('The model catalog is not loaded yet.');
  const chosen = settings.engines.models;
  const paths = Object.values(chosen).filter((p): p is string => Boolean(p));
  const gone = new Set(await invoke<string[]>('missing_files', { paths }));
  return planRestore(chosen, settings.setupChoice, catalog, gone, Boolean(setupInfo?.comfyuiInstalled));
}

/** Downloads what the plan says, one at a time, saying what it is doing. */
export async function restore(plan: RestorePlan, step: (text: string) => void): Promise<string[]> {
  const failed: string[] = [];
  for (const { engine, model } of plan.models) {
    step(`Downloading ${model.name}...`);
    const path = await downloadModel(model);
    if (path) chooseModel(engine, path);
    else failed.push(model.name);
  }
  if (plan.art) {
    step('Checking character art (ComfyUI and its models)...');
    await installComfyui(plan.art.gpu);
    if (useBoundStore.getState().comfyInstall?.error) failed.push('ComfyUI');
    step('Checking SAM2...');
    await invoke('download_sam2').catch(() => failed.push('SAM2'));
  }
  return failed;
}
