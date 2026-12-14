import type { StateCreator } from 'zustand';
import type { EngineName, EngineStatus } from '../../core/types/engine';

export interface EngineSlice {
  engines: Partial<Record<EngineName, EngineStatus>>;
  setEngines: (engines: EngineStatus[]) => void;
}

export const createEngineSlice: StateCreator<EngineSlice> = (set) => ({
  engines: {},
  setEngines: (engines) => set({ engines: Object.fromEntries(engines.map((e) => [e.engine, e])) }),
});
