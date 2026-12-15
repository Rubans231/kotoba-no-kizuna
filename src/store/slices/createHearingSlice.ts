import type { StateCreator } from 'zustand';
import type { Listening } from '../../core/types/hearing';

export interface HearingSlice {
  listening: Listening | null;
  /** How loud the microphone is, 0 to 1. */
  micLevel: number;
  setListening: (listening: Listening | null) => void;
  setListeningState: (state: Listening['state']) => void;
  setMicLevel: (level: number) => void;
}

export const createHearingSlice: StateCreator<HearingSlice> = (set) => ({
  listening: null,
  micLevel: 0,
  setListening: (listening) => set({ listening, micLevel: 0 }),
  setListeningState: (state) => set((s) => (s.listening ? { listening: { ...s.listening, state } } : {})),
  setMicLevel: (micLevel) => set({ micLevel }),
});
