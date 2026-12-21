import { useBoundStore } from '../store/useBoundStore';
import type { PageTab } from '../data/pages';
import { openSubject } from './subjectActions';
import { openDeck } from './studyActions';

/** Goes to a page the way a click in the sidebar does. */
export function openPage(tab: PageTab): void {
  if (tab === 'decks') return openDeck(null);
  if (tab === 'subjects') return openSubject(null);
  if (tab === 'abilities') useBoundStore.getState().setHasUnseenAbilityUnlock(false);
  useBoundStore.getState().setActiveTab(tab);
}
