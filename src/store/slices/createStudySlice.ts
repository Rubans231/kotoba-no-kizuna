import type { StateCreator } from 'zustand';
import type { Deck, ReviewEntry, SessionRequest, StudyCard } from '../../core/types/study';

export interface StudySlice {
  decks: Record<string, Deck>;
  cards: Record<string, StudyCard>;
  /** Oldest first. */
  reviews: ReviewEntry[];
  setStudyData: (data: { decks: Deck[]; cards: StudyCard[]; reviews: ReviewEntry[] }) => void;
  putDeck: (deck: Deck) => void;
  putCards: (cards: StudyCard[]) => void;
  removeFromStore: (ids: { decks?: string[]; cards?: string[] }) => void;
  addReview: (review: ReviewEntry) => void;
  removeReview: (id: string) => void;
  /** The deck open on the home page; null is the overview. */
  openDeckId: string | null;
  setOpenDeckId: (id: string | null) => void;
  session: SessionRequest | null;
  setSession: (session: SessionRequest | null) => void;
  /** What the card browser is searching for. */
  browseQuery: string;
  setBrowseQuery: (query: string) => void;
}

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((item) => [item.id, item]));
const without = <T>(record: Record<string, T>, ids: string[] = []) => {
  const gone = new Set(ids);
  return Object.fromEntries(Object.entries(record).filter(([id]) => !gone.has(id)));
};

export const createStudySlice: StateCreator<StudySlice> = (set) => ({
  decks: {},
  cards: {},
  reviews: [],
  setStudyData: ({ decks, cards, reviews }) => set({ decks: byId(decks), cards: byId(cards), reviews }),
  putDeck: (deck) => set((s) => ({ decks: { ...s.decks, [deck.id]: deck } })),
  putCards: (cards) => set((s) => ({ cards: { ...s.cards, ...byId(cards) } })),
  removeFromStore: ({ decks, cards }) => set((s) => ({ decks: without(s.decks, decks), cards: without(s.cards, cards) })),
  addReview: (review) => set((s) => ({ reviews: [...s.reviews, review] })),
  removeReview: (id) => set((s) => ({ reviews: s.reviews.filter((r) => r.id !== id) })),
  openDeckId: null,
  setOpenDeckId: (id) => set({ openDeckId: id }),
  session: null,
  setSession: (session) => set({ session }),
  browseQuery: '',
  setBrowseQuery: (query) => set({ browseQuery: query }),
});
