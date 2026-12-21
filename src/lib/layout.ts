import { pageName } from './i18n';
import { PAGE_INFO, pageInfo } from '../data/pages';
import type { PageTab } from '../data/pages';
import type { HomeWidget, NavPlace, UiSettings } from '../core/types/ui';

/*
 * Where pages are: in the sidebar (list or "More"), on the home page as a
 * widget, both or neither. A page that is nowhere is still reachable from the
 * command palette and its key, so turning a page off never loses it.
 */

export interface Nav {
  main: PageTab[];
  more: PageTab[];
}

/** Where a page is when the player has not said: commissions follow their older setting. */
function defaultPlace(tab: PageTab, commissionsPage: boolean): NavPlace {
  if (tab === 'commissions') return commissionsPage ? 'more' : 'off';
  return pageInfo(tab)?.place ?? 'off';
}

export function placeOf(ui: Pick<UiSettings, 'navPlace'>, tab: PageTab, commissionsPage: boolean): NavPlace {
  const chosen = ui.navPlace[tab] ?? defaultPlace(tab, commissionsPage);
  // The essential pages are always in the list.
  return chosen === 'off' && pageInfo(tab)?.essential ? 'main' : chosen;
}

/** All pages in the order of the player's list: theirs first, then any they have not placed. */
export function orderedTabs(ui: Pick<UiSettings, 'navOrder'>): PageTab[] {
  const known = PAGE_INFO.map((page) => page.tab);
  const chosen = ui.navOrder.filter((tab): tab is PageTab => (known as string[]).includes(tab));
  const unique = chosen.filter((tab, i) => chosen.indexOf(tab) === i);
  return [...unique, ...known.filter((tab) => !unique.includes(tab))];
}

export function navFor(ui: Pick<UiSettings, 'navOrder' | 'navPlace'>, commissionsPage: boolean): Nav {
  const nav: Nav = { main: [], more: [] };
  for (const tab of orderedTabs(ui)) {
    const place = placeOf(ui, tab, commissionsPage);
    if (place !== 'off') nav[place].push(tab);
  }
  return nav;
}

/** `tab` moved to just before `before`, or to the end. */
export function moveBefore<T>(list: T[], tab: T, before: T | null): T[] {
  const without = list.filter((x) => x !== tab);
  const at = before === null ? -1 : without.indexOf(before);
  if (at < 0) return [...without, tab];
  return [...without.slice(0, at), tab, ...without.slice(at)];
}

/** `item` moved one place earlier or later in the list. */
export function shift<T>(list: T[], item: T, by: -1 | 1): T[] {
  const from = list.indexOf(item);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// ---------------------------------------------------------------------------
// Home page
// ---------------------------------------------------------------------------

/** What the home page has had since before it could be changed. */
export const DEFAULT_HOME: HomeWidget[] = [
  { id: 'welcome', cols: 4, tall: false },
  { id: 'today', cols: 4, tall: false },
  { id: 'heatmap', cols: 4, tall: false },
  { id: 'decks', cols: 4, tall: false },
  { id: 'incomplete', cols: 4, tall: false },
];

/** The widgets that are not pages. */
export const BUILT_IN_WIDGETS: Record<string, string> = {
  welcome: 'Welcome',
  today: 'Today',
  heatmap: 'Heatmap',
  decks: 'Decks',
  incomplete: 'Cards to complete',
  companion: 'Companion',
};

export function widgetLabel(id: string): string {
  if (id.startsWith('page:')) return pageName(id.slice(5), pageInfo(id.slice(5))?.label ?? id);
  return BUILT_IN_WIDGETS[id] ?? id;
}

export function isWidget(id: string): boolean {
  if (id.startsWith('page:')) return pageInfo(id.slice(5))?.widget === id;
  return id in BUILT_IN_WIDGETS;
}

/** The page behind a `page:` widget. */
export function widgetPage(id: string): PageTab | null {
  return id.startsWith('page:') && isWidget(id) ? (id.slice(5) as PageTab) : null;
}

export function homeWidgets(ui: Pick<UiSettings, 'home'>): HomeWidget[] {
  const list = ui.home ?? DEFAULT_HOME;
  return list.filter((widget, i) => isWidget(widget.id) && list.findIndex((w) => w.id === widget.id) === i);
}

/** Every widget that could be added and is not on the page. */
export function addable(current: HomeWidget[]): string[] {
  const all = [...Object.keys(BUILT_IN_WIDGETS), ...PAGE_INFO.map((page) => page.widget).filter((id): id is string => !!id && id.startsWith('page:'))];
  return all.filter((id) => !current.some((widget) => widget.id === id));
}

/** The widget a page is, if it can be one. */
export function widgetOfTab(tab: string): string | null {
  return pageInfo(tab)?.widget ?? null;
}

export function addWidget(current: HomeWidget[], id: string, before: string | null = null): HomeWidget[] {
  if (!isWidget(id) || current.some((widget) => widget.id === id)) return current;
  const widget: HomeWidget = { id, cols: id.startsWith('page:') ? 4 : 2, tall: false };
  const at = before === null ? -1 : current.findIndex((w) => w.id === before);
  return at < 0 ? [...current, widget] : [...current.slice(0, at), widget, ...current.slice(at)];
}

export function resize(current: HomeWidget[], id: string, by: -1 | 1): HomeWidget[] {
  return current.map((w) => (w.id === id ? { ...w, cols: Math.min(4, Math.max(1, w.cols + by)) as HomeWidget['cols'] } : w));
}
