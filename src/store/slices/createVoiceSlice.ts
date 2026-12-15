import type { StateCreator } from 'zustand';

export interface VoiceSlice {
  /** What is being spoken: a message, a card or a sample, by ID. */
  speaking: { id: string; state: 'preparing' | 'playing' } | null;
  setSpeaking: (speaking: VoiceSlice['speaking']) => void;
  /** How loud the voice is now, 0 to 1 (RMS), for the lips. */
  voiceLevel: number;
  setVoiceLevel: (level: number) => void;
}

export const createVoiceSlice: StateCreator<VoiceSlice> = (set) => ({
  speaking: null,
  setSpeaking: (speaking) => set({ speaking }),
  voiceLevel: 0,
  setVoiceLevel: (voiceLevel) => set({ voiceLevel }),
});
