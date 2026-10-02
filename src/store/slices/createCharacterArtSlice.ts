import type { StateCreator } from 'zustand';
import type { CharacterArt } from '../../core/types/characterArt';

export interface CharacterArtSlice {
  characterArt: Record<string, CharacterArt>;
  setAllCharacterArt: (list: CharacterArt[]) => void;
  upsertCharacterArtInStore: (art: CharacterArt) => void;
  /** Art jobs queued or running, as `${characterId}:${kind}` keys - lets the UI show "painting..." placeholders. */
  artInFlight: string[];
  setArtInFlight: (key: string, inFlight: boolean) => void;
  clearArtInFlight: () => void;
}

export const createCharacterArtSlice: StateCreator<CharacterArtSlice> = (set) => ({
  characterArt: {},
  setAllCharacterArt: (list) =>
    set({ characterArt: list.reduce((acc, curr) => ({ ...acc, [curr.characterId]: curr }), {}) }),
  upsertCharacterArtInStore: (art) =>
    set((state) => ({ characterArt: { ...state.characterArt, [art.characterId]: art } })),
  artInFlight: [],
  setArtInFlight: (key, inFlight) =>
    set((state) => {
      const has = state.artInFlight.includes(key);
      if (inFlight === has) return state;
      return { artInFlight: inFlight ? [...state.artInFlight, key] : state.artInFlight.filter((k) => k !== key) };
    }),
  clearArtInFlight: () => set({ artInFlight: [] }),
});
