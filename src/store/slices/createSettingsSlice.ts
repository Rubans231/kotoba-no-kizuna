import type { StateCreator } from 'zustand';
import { DEFAULT_SETTINGS } from '../../core/types/settings';
import type { AppSettings } from '../../core/types/settings';

export interface SettingsSlice {
  settings: AppSettings;
  patchSettings: (patch: Partial<AppSettings>) => void;
}

export const createSettingsSlice: StateCreator<SettingsSlice> = (set) => ({
  settings: DEFAULT_SETTINGS,
  patchSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
});
