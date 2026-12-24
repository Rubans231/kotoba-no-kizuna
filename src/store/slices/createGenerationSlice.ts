import type { StateCreator } from 'zustand';

/** The background generation (src/lib/generation/queue.ts), for its progress bar. */
export interface GenerationProgress {
  running: boolean;
  /** What is being made, such as "Shop items". */
  group: string;
  /** The item being made now, such as "Matcha set". */
  current: string;
  done: number;
  total: number;
  /** Why the last item failed, if it did. It is tried again on the next run. */
  error: string | null;
}

export interface GenerationSlice {
  /** Made in the background, by key: a file path or JSON (generated_assets). */
  generatedAssets: Record<string, string>;
  generation: GenerationProgress;
  setGeneratedAssets: (assets: Record<string, string>) => void;
  putGeneratedAsset: (key: string, value: string) => void;
  dropGeneratedAssets: (keyPrefix: string) => void;
  patchGeneration: (patch: Partial<GenerationProgress>) => void;
}

export const IDLE_GENERATION: GenerationProgress = { running: false, group: '', current: '', done: 0, total: 0, error: null };

export const createGenerationSlice: StateCreator<GenerationSlice> = (set) => ({
  generatedAssets: {},
  generation: IDLE_GENERATION,
  setGeneratedAssets: (generatedAssets) => set({ generatedAssets }),
  putGeneratedAsset: (key, value) => set((s) => ({ generatedAssets: { ...s.generatedAssets, [key]: value } })),
  dropGeneratedAssets: (keyPrefix) =>
    set((s) => ({ generatedAssets: Object.fromEntries(Object.entries(s.generatedAssets).filter(([key]) => !key.startsWith(keyPrefix))) })),
  patchGeneration: (patch) => set((s) => ({ generation: { ...s.generation, ...patch } })),
});
