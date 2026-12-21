import { useEffect } from 'react';
import { useBoundStore } from '../store/useBoundStore';
import type { AppTab } from '../store/slices/createUiSlice';

/** A list of places with a position in it, like the history of a browser. */
export class History<T> {
  private items: T[] = [];
  private at = -1;

  private readonly same: (a: T, b: T) => boolean;
  private readonly limit: number;

  constructor(same: (a: T, b: T) => boolean, limit = 60) {
    this.same = same;
    this.limit = limit;
  }

  /** A new place: what was forward of the current one is dropped. The same place twice counts once. */
  push(item: T): void {
    if (this.at >= 0 && this.same(this.items[this.at], item)) {
      this.items[this.at] = item;
      return;
    }
    this.items = [...this.items.slice(0, this.at + 1), item].slice(-this.limit);
    this.at = this.items.length - 1;
  }

  get canGoBack(): boolean {
    return this.at > 0;
  }

  get canGoForward(): boolean {
    return this.at >= 0 && this.at < this.items.length - 1;
  }

  back(): T | null {
    return this.canGoBack ? this.items[--this.at] : null;
  }

  forward(): T | null {
    return this.canGoForward ? this.items[++this.at] : null;
  }
}

/** A page, and which part of it is open (the shop's tab, the deck, ...). */
export interface Place {
  tab: AppTab;
  sub: string;
}

const same = (a: Place, b: Place) => a.tab === b.tab && a.sub === b.sub;

/** Which part of a page is open, read from the store. */
function subOf(tab: AppTab): string {
  const s = useBoundStore.getState();
  switch (tab) {
    case 'decks':
      return s.openDeckId ?? '';
    case 'subjects':
      return s.openSubjectId ?? '';
    case 'shop':
      return s.shopTab;
    case 'profile':
      return s.profileSection;
    case 'settings':
      return s.settingsSection;
    default:
      return '';
  }
}

function open({ tab, sub }: Place): void {
  const s = useBoundStore.getState();
  switch (tab) {
    case 'decks':
      s.setOpenDeckId(sub || null);
      break;
    case 'subjects':
      s.setOpenSubjectId(sub || null);
      break;
    case 'shop':
      s.setShopTab(sub as typeof s.shopTab);
      break;
    case 'profile':
      s.setProfileSection(sub as typeof s.profileSection);
      break;
    case 'settings':
      s.setSettingsSection(sub);
      break;
  }
  s.setActiveTab(tab);
}

const history = new History<Place>(same);
/** While going back or forward, the change is not a new place. */
let moving = false;

export function goBack(): void {
  go(history.back());
}

export function goForward(): void {
  go(history.forward());
}

function go(place: Place | null): void {
  if (!place) return;
  moving = true;
  try {
    open(place);
  } finally {
    moving = false;
  }
}

/** Remembers where the player has been, and goes back or forward with the side buttons of the mouse. */
export function useNavHistory(): void {
  useEffect(() => {
    const record = () => {
      const { activeTab } = useBoundStore.getState();
      // A study session ends by itself: it is not somewhere to come back to.
      if (moving || activeTab === 'study') return;
      history.push({ tab: activeTab, sub: subOf(activeTab) });
    };
    record();
    const unsubscribe = useBoundStore.subscribe(record);

    // Buttons 3 and 4 are back and forward. The webview would also move its own history.
    const side = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.type === 'mouseup') (e.button === 3 ? goBack : goForward)();
    };
    window.addEventListener('mousedown', side);
    window.addEventListener('mouseup', side);
    window.addEventListener('auxclick', side);
    return () => {
      unsubscribe();
      window.removeEventListener('mousedown', side);
      window.removeEventListener('mouseup', side);
      window.removeEventListener('auxclick', side);
    };
  }, []);
}
