import type { StateCreator } from 'zustand';

export interface VoiceSlice {
  /** What is being spoken: a message, a card or a sample, by ID. */
  speaking: { id: string; state: 'preparing' | 'playing' } | null;
  setSpeaking: (speaking: VoiceSlice['speaking']) => void;
}

export const createVoiceSlice: StateCreator<VoiceSlice> = (set) => ({
  speaking: null,
  setSpeaking: (speaking) => set({ speaking }),
});
