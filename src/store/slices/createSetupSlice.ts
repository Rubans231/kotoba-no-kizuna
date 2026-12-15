import type { StateCreator } from 'zustand';
import type { Catalog, Download, FoundModel, SetupInfo } from '../../core/types/models';

export interface ComfyInstall {
  running: boolean;
  /** The last lines it printed. */
  lines: string[];
  error: string | null;
  finished: boolean;
}

export interface SetupSlice {
  catalog: Catalog | null;
  setupInfo: SetupInfo | null;
  foundModels: FoundModel[];
  /** By catalog ID. */
  downloads: Record<string, Download>;
  comfyInstall: ComfyInstall | null;
  setSetupData: (data: { catalog: Catalog; setupInfo: SetupInfo }) => void;
  setFoundModels: (models: FoundModel[]) => void;
  patchDownload: (id: string, patch: Partial<Download>) => void;
  setComfyInstall: (update: (before: ComfyInstall | null) => ComfyInstall | null) => void;
}

const NEW_DOWNLOAD: Download = { done: 0, total: 0, error: null, finished: false };

export const createSetupSlice: StateCreator<SetupSlice> = (set) => ({
  catalog: null,
  setupInfo: null,
  foundModels: [],
  downloads: {},
  comfyInstall: null,
  setSetupData: (data) => set(data),
  setFoundModels: (foundModels) => set({ foundModels }),
  patchDownload: (id, patch) => set((s) => ({ downloads: { ...s.downloads, [id]: { ...(s.downloads[id] ?? NEW_DOWNLOAD), ...patch } } })),
  setComfyInstall: (update) => set((s) => ({ comfyInstall: update(s.comfyInstall) })),
});
