import type { EngineName } from './engine';

/** Presets of models, like a game's graphics settings (src-tauri/src/models/catalog.rs). */
export type Tier = 'low' | 'medium' | 'high' | 'ultra';

/** Memory in MiB throughout, as the backend reports it. */
export interface Gpu {
  name: string;
  memoryMb: number;
  /** Shares the computer's memory, as on Apple Silicon. */
  unified: boolean;
}

export interface Hardware {
  gpus: Gpu[];
  memoryMb: number;
  threads: number;
  diskFreeMb: number | null;
}

export interface Scan {
  hardware: Hardware;
  recommended: Tier;
  /** What install_comfyui is told about the graphics card. */
  comfyuiGpu: string;
}

export interface CatalogModel {
  id: string;
  engine: EngineName;
  name: string;
  repo: string;
  commit: string;
  file: string;
  bytes: number;
  sha256: string;
}

export interface Preset {
  tier: Tier;
  fromMb: number;
  llm: string;
  context: number;
  voice: string;
  hearing: string;
  art: boolean;
}

export interface Catalog {
  models: CatalogModel[];
  presets: Preset[];
  artBytes: number;
}

/** A model file on this computer. */
export interface FoundModel {
  path: string;
  name: string;
  engine: EngineName;
  sizeMb: number;
}

export interface SetupInfo {
  /** The edition with the engines inside. */
  complete: boolean;
  modelsDir: string;
  comfyuiInstalled: boolean;
}

export interface Download {
  done: number;
  total: number;
  error: string | null;
  finished: boolean;
}
