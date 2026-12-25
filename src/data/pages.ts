import type { NavPlace } from '../core/types/ui';

/** Every page that can be in the sidebar, in the default order. `study` is a session, not a page. */
export type PageTab =
  | 'home' | 'add' | 'browse' | 'decks' | 'stats' | 'chat' | 'headmaster' | 'subjects' | 'gacha' | 'shop' | 'settings'
  | 'commissions' | 'abilities' | 'studio' | 'archive' | 'sandbox' | 'profile' | 'collection' | 'lecture' | 'homework' | 'stories' | 'world';

export interface PageInfo {
  tab: PageTab;
  label: string;
  /** Where it is until the player moves it. */
  place: NavPlace;
  /** Never off: without these the player could not get around or undo their changes. */
  essential?: boolean;
  /**
   * What it is on the home page. `null`: it cannot be a widget (it needs the whole page, or is the home page).
   * The chat is the companion widget.
   */
  widget: string | null;
}

export const PAGE_INFO: PageInfo[] = [
  { tab: 'home', label: 'Home', place: 'main', essential: true, widget: null },
  { tab: 'add', label: 'Add', place: 'main', widget: 'page:add' },
  { tab: 'browse', label: 'Browse', place: 'main', widget: 'page:browse' },
  { tab: 'decks', label: 'Decks', place: 'off', widget: 'decks' },
  { tab: 'stats', label: 'Stats', place: 'main', widget: 'page:stats' },
  { tab: 'profile', label: 'Profile', place: 'off', widget: 'page:profile' },
  { tab: 'chat', label: 'Chat', place: 'main', widget: 'companion' },
  { tab: 'headmaster', label: 'Headmaster', place: 'main', widget: null },
  { tab: 'subjects', label: 'Subjects', place: 'main', widget: 'page:subjects' },
  { tab: 'lecture', label: 'Lecture', place: 'main', widget: 'page:lecture' },
  { tab: 'homework', label: 'Homework', place: 'main', widget: 'page:homework' },
  { tab: 'stories', label: 'Stories', place: 'main', widget: 'page:stories' },
  { tab: 'world', label: 'World', place: 'main', widget: null },
  { tab: 'gacha', label: 'Summon', place: 'main', widget: 'page:gacha' },
  { tab: 'shop', label: 'Shop', place: 'main', widget: 'page:shop' },
  { tab: 'settings', label: 'Settings', place: 'main', essential: true, widget: null },
  { tab: 'commissions', label: 'Commissions', place: 'more', widget: 'page:commissions' },
  { tab: 'collection', label: 'Collection', place: 'more', widget: 'page:collection' },
  { tab: 'abilities', label: 'Talents', place: 'more', widget: 'page:abilities' },
  { tab: 'studio', label: 'Studio', place: 'more', widget: 'page:studio' },
  { tab: 'archive', label: 'Archive', place: 'more', widget: 'page:archive' },
  { tab: 'sandbox', label: 'Sandbox', place: 'more', widget: 'page:sandbox' },
];

export const pageInfo = (tab: string): PageInfo | undefined => PAGE_INFO.find((page) => page.tab === tab);
