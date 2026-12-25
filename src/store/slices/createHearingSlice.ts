import type { StateCreator } from 'zustand';
import type { Listening } from '../../core/types/hearing';

export interface HearingSlice {
  listening: Listening | null;
  // How loud the microphone is lives in src/lib/voice/levels.ts: it changes too often for the store.
  setListening: (listening: Listening | null) => void;
  setListeningState: (state: Listening['state']) => void;
}

export const createHearingSlice: StateCreator<HearingSlice> = (set) => ({
  listening: null,
  setListening: (listening) => set({ listening }),
  setListeningState: (state) => set((s) => (s.listening ? { listening: { ...s.listening, state } } : {})),
});
