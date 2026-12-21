import { useBoundStore } from '../../store/useBoundStore';
import { PAGE_INFO } from '../../data/pages';
import type { PageTab } from '../../data/pages';
import type { KeyMode } from '../../core/types/ui';
import { navFor } from '../layout';
import { openPage } from '../openPage';
import { goBack, goForward } from '../navHistory';
import { newHeadmasterChat } from '../headmasterActions';
import { startSession, studyDataFrom } from '../studyActions';
import { cardsForToday } from '../study/queue';
import { countCards } from '../useToday';
import { THEMES } from '../theme';
import { changeUi } from '../uiSettings';
import { pageName, tr } from '../i18n';
import type { Bindings } from './combo';

export interface ActionDef {
  id: string;
  label: string;
  group: string;
  normal: string[];
  vim: string[];
  /** Always keeps at least one key, so the player can always get to the palette and the settings. */
  locked?: boolean;
  run: () => void;
}

const state = () => useBoundStore.getState();

/** Alt+1.. and g then a letter for the pages. */
const PAGE_KEYS: Partial<Record<PageTab, { normal: string[]; vim: string[] }>> = {
  home: { normal: ['Alt+1'], vim: ['g h'] },
  add: { normal: ['Alt+2'], vim: ['g a'] },
  browse: { normal: ['Alt+3'], vim: ['g b'] },
  stats: { normal: ['Alt+4'], vim: ['g s'] },
  chat: { normal: ['Alt+5'], vim: ['g c'] },
  headmaster: { normal: ['Alt+6'], vim: ['g m'] },
  subjects: { normal: ['Alt+7'], vim: ['g l'] },
  gacha: { normal: ['Alt+8'], vim: ['g w'] },
  shop: { normal: ['Alt+9'], vim: ['g p'] },
  settings: { normal: ['Ctrl+,'], vim: ['Ctrl+,', 'g ,'] },
  profile: { normal: ['Alt+0'], vim: ['g u'] },
  collection: { normal: [], vim: ['g k'] },
  commissions: { normal: [], vim: ['g o'] },
  abilities: { normal: [], vim: ['g x'] },
  studio: { normal: [], vim: ['g d'] },
  archive: { normal: [], vim: ['g v'] },
};

/** The page the keys scroll. */
function pageBox(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.shell__page:not([hidden])');
}

function scroll(by: (box: HTMLElement) => number | 'top' | 'bottom') {
  return () => {
    // The chat scrolls inside itself.
    const box = pageBox()?.querySelector<HTMLElement>('[data-scroll]') ?? pageBox();
    if (!box) return;
    const amount = by(box);
    if (amount === 'top') box.scrollTo({ top: 0 });
    else if (amount === 'bottom') box.scrollTo({ top: box.scrollHeight });
    else box.scrollBy({ top: amount });
  };
}

function focusInput(): void {
  const page = pageBox();
  const field = page?.querySelector<HTMLElement>('[data-composer]') ?? page?.querySelector<HTMLElement>('textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file])');
  field?.focus();
}

/** Moves to the next page in the sidebar, in the direction asked. */
function step(by: 1 | -1) {
  return () => {
    const { settings, activeTab } = state();
    const nav = navFor(settings.ui, settings.commissionsIn === 'page');
    const list = [...nav.main, ...nav.more];
    const at = list.indexOf(activeTab as PageTab);
    openPage(list[(Math.max(at, 0) + by + list.length) % list.length]);
  };
}

function cycleTheme() {
  const ids = THEMES.map((t) => t.id);
  const now = ids.indexOf(state().settings.ui.theme);
  changeUi({ theme: ids[(now + 1) % ids.length] });
}

function studyDue(minutes?: number) {
  return () => {
    const roots = Object.values(state().decks).filter((d) => d.parentId === null);
    const byDeck = cardsForToday(studyDataFrom(state()), new Date());
    const due = roots.reduce((n, deck) => n + countCards(byDeck[deck.id]), 0);
    if (due > 0) startSession({ kind: 'due', deckId: null, ...(minutes ? { minutes } : {}) });
  };
}

export const ACTIONS: ActionDef[] = [
  ...PAGE_INFO.map((page): ActionDef => ({
    id: `go.${page.tab}`,
    // A getter: the language can change while the app runs.
    get label() {
      return tr('go.to', { page: pageName(page.tab, page.label) });
    },
    group: 'Go to',
    normal: PAGE_KEYS[page.tab]?.normal ?? [],
    vim: PAGE_KEYS[page.tab]?.vim ?? [],
    locked: page.tab === 'settings',
    run: () => openPage(page.tab),
  })),
  { id: 'go.next', label: 'Next page in the sidebar', group: 'Go to', normal: ['Ctrl+PageDown'], vim: ['g t'], run: step(1) },
  { id: 'go.previous', label: 'Previous page in the sidebar', group: 'Go to', normal: ['Ctrl+PageUp'], vim: ['g T'], run: step(-1) },
  { id: 'go.back', label: 'Back (to the page before)', group: 'Go to', normal: ['Alt+ArrowLeft'], vim: ['Ctrl+o'], run: goBack },
  { id: 'go.forward', label: 'Forward', group: 'Go to', normal: ['Alt+ArrowRight'], vim: ['Ctrl+i'], run: goForward },
  { id: 'palette.open', label: 'Search pages and commands', group: 'App', normal: ['Ctrl+k'], vim: ['Ctrl+k', ':'], locked: true, run: () => state().setPaletteOpen(true) },
  { id: 'tour.start', get label() { return tr('tour.start'); }, group: 'App', normal: [], vim: [], run: () => { state().setTourStep(0); state().setTourOpen(true); } },
  {
    id: 'keys.help',
    label: 'Show the keys',
    group: 'App',
    normal: ['F1'],
    vim: ['F1', '?'],
    run: () => {
      state().setSettingsSection('Keys');
      openPage('settings');
    },
  },
  { id: 'sidebar.compact', label: 'Sidebar: expanded or compact', group: 'Sidebar', normal: ['Ctrl+b'], vim: ['Ctrl+b'], run: toggleCompact },
  { id: 'sidebar.hide', label: 'Sidebar: hide or show', group: 'Sidebar', normal: ['Ctrl+Shift+b'], vim: ['Ctrl+Shift+b'], run: toggleHidden },
  {
    id: 'home.edit',
    label: 'Rearrange the home page',
    group: 'Home',
    normal: ['Alt+e'],
    vim: ['g e'],
    run: () => {
      openPage('home');
      state().setHomeEditing(!state().homeEditing);
    },
  },
  {
    id: 'headmaster.new',
    label: 'New chat with the headmaster',
    group: 'Go to',
    normal: ['Alt+n'],
    vim: ['g n'],
    run: () => {
      openPage('headmaster');
      newHeadmasterChat();
    },
  },
  { id: 'study.due', label: 'Study everything due', group: 'Study', normal: ['Alt+s'], vim: ['s s'], run: studyDue() },
  { id: 'study.five', label: 'Study for five minutes', group: 'Study', normal: ['Alt+Shift+s'], vim: ['s f'], run: studyDue(5) },
  { id: 'focus.input', label: 'Go to the text field of the page', group: 'Page', normal: ['Alt+i'], vim: ['i', '/'], run: focusInput },
  {
    id: 'focus.leave',
    label: 'Leave the text field',
    group: 'Page',
    normal: [],
    vim: ['Escape'],
    run: () => (document.activeElement as HTMLElement | null)?.blur?.(),
  },
  { id: 'scroll.down', label: 'Scroll down', group: 'Page', normal: [], vim: ['j'], run: scroll(() => 90) },
  { id: 'scroll.up', label: 'Scroll up', group: 'Page', normal: [], vim: ['k'], run: scroll(() => -90) },
  { id: 'scroll.pageDown', label: 'Scroll half a page down', group: 'Page', normal: [], vim: ['Ctrl+d'], run: scroll((b) => b.clientHeight / 2) },
  { id: 'scroll.pageUp', label: 'Scroll half a page up', group: 'Page', normal: [], vim: ['Ctrl+u'], run: scroll((b) => -b.clientHeight / 2) },
  { id: 'scroll.top', label: 'Scroll to the top', group: 'Page', normal: [], vim: ['g g'], run: scroll(() => 'top') },
  { id: 'scroll.bottom', label: 'Scroll to the bottom', group: 'Page', normal: [], vim: ['G'], run: scroll(() => 'bottom') },
  { id: 'theme.cycle', label: 'Next theme', group: 'App', normal: [], vim: [], run: cycleTheme },
];

export function toggleCompact(): void {
  const { settings } = state();
  if (settings.ui.sidebarHidden) return changeUi({ sidebarHidden: false });
  const narrow = document.querySelector('.sidebar--narrow') !== null;
  changeUi({ sidebar: narrow ? 'expanded' : 'compact' });
}

export function toggleHidden(): void {
  changeUi({ sidebarHidden: !state().settings.ui.sidebarHidden });
}

export const actionById = (id: string): ActionDef | undefined => ACTIONS.find((a) => a.id === id);

/** What an action's keys are: the player's own, else the defaults of the mode. */
export function keysOf(action: ActionDef, mode: KeyMode, saved: Record<string, string[]>): string[] {
  return saved[action.id] ?? action[mode];
}

export function bindingsFor(mode: KeyMode, saved: Record<string, string[]>): Bindings {
  return Object.fromEntries(ACTIONS.map((a) => [a.id, keysOf(a, mode, saved)]));
}
