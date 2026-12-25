import type { StateCreator } from 'zustand';

export interface VoiceSlice {
  /** What is being spoken: a message, a card or a sample, by ID. */
  speaking: { id: string; state: 'preparing' | 'playing' } | null;
  setSpeaking: (speaking: VoiceSlice['speaking']) => void;
  // How loud the voice is lives in src/lib/voice/levels.ts: it changes too often for the store.
}

export const createVoiceSlice: StateCreator<VoiceSlice> = (set) => ({
  speaking: null,
  setSpeaking: (speaking) => set({ speaking }),
});
