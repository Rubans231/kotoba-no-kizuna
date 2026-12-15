import type { StateCreator } from 'zustand';
import type { Observation } from '../../lib/learner/observations';

export interface LearnerSlice {
  /** What was seen about the player recently (src/lib/learner/). */
  observations: Observation[];
  setObservations: (observations: Observation[]) => void;
  addObservations: (observations: Observation[]) => void;
}

export const createLearnerSlice: StateCreator<LearnerSlice> = (set) => ({
  observations: [],
  setObservations: (observations) => set({ observations }),
  addObservations: (more) => set((s) => ({ observations: [...s.observations, ...more] })),
});
