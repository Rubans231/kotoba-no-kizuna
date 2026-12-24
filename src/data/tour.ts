import type { AppTab } from '../store/slices/createUiSlice';

/** The steps of the first-run tour, in order. The words are in src/lib/i18n/messages.ts as `tour.<id>.title` and `.body`. */
export interface TourStep {
  id: string;
  /** The page "Go there" opens; none for the first and last. */
  tab?: AppTab;
}

export const TOUR: TourStep[] = [
  { id: 'welcome' },
  { id: 'subjects', tab: 'subjects' },
  { id: 'chat', tab: 'chat' },
  { id: 'study', tab: 'home' },
  { id: 'lecture', tab: 'lecture' },
  { id: 'homework', tab: 'homework' },
  { id: 'summon', tab: 'gacha' },
  { id: 'customize', tab: 'settings' },
  { id: 'language', tab: 'settings' },
  { id: 'done' },
];
