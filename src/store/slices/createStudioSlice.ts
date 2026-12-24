import type { StateCreator } from 'zustand';
import type { StudioState } from '../../core/types/studio';

/** What is happening to one character's design or one of her images. */
export interface StudioJob {
  /** Shown while it runs, e.g. "Redrawing". Null once it's over. */
  label: string | null;
  error: string | null;
}

export interface StudioSlice {
  studioStates: Record<string, StudioState>;
  setAllStudioStates: (list: StudioState[]) => void;
  upsertStudioStateInStore: (state: StudioState) => void;
  /** Changes the player asked for, by character ID or image path. */
  studioJobs: Record<string, StudioJob>;
  setStudioJob: (key: string, job: StudioJob | null) => void;
  /** The character open in the Studio tab. */
  studioCharacterId: string | null;
  setStudioCharacterId: (characterId: string | null) => void;
  /** Whose LoRA is being worked on right now; null when training is idle. */
  activeLoraTraining: string | null;
  setActiveLoraTraining: (characterId: string | null) => void;
  /** Short text for the Log button while training waits or runs, e.g. "LoRA 12%". */
  loraTrainingStatus: string | null;
  setLoraTrainingStatus: (status: string | null) => void;
}

export const createStudioSlice: StateCreator<StudioSlice> = (set) => ({
  studioStates: {},
  setAllStudioStates: (list) => set({ studioStates: Object.fromEntries(list.map((state) => [state.characterId, state])) }),
  upsertStudioStateInStore: (state) =>
    set((prev) => ({ studioStates: { ...prev.studioStates, [state.characterId]: state } })),
  studioJobs: {},
  setStudioJob: (key, job) =>
    set((prev) => {
      const { [key]: _previous, ...rest } = prev.studioJobs;
      return { studioJobs: job ? { ...rest, [key]: job } : rest };
    }),
  studioCharacterId: null,
  setStudioCharacterId: (characterId) => set({ studioCharacterId: characterId }),
  activeLoraTraining: null,
  setActiveLoraTraining: (characterId) => set({ activeLoraTraining: characterId }),
  loraTrainingStatus: null,
  setLoraTrainingStatus: (status) => set({ loraTrainingStatus: status }),
});
