/**
 * The notifications as on a phone: each comes in as a banner, then waits
 * under the bell, in the notification centre, until it is dismissed.
 * Pure: the store and the component call these.
 */

/** What these functions need to know about a notification. */
export interface Kept {
  id: string;
  kind: string;
  /** Work going on: how far it is, 0 to 1. */
  progress?: number;
  action?: unknown;
  /** When it came, in ms. */
  at: number;
  read: boolean;
  /** Shown as a banner right now. */
  banner: boolean;
}

/** At most this many banners at once; older ones go straight under the bell. */
export const MAX_BANNERS = 3;
/** The history keeps this many; more only while they are unread or going on. */
export const HISTORY = 50;
/** Never more than this, unread or not (work going on is never dropped). */
export const HISTORY_HARD = 100;

/** Work going on: pinned on top of the centre, never cleared by "Clear all". */
export function isOngoing(n: { kind: string; progress?: number }): boolean {
  return n.kind === 'work' || n.progress !== undefined;
}

/**
 * The list, newest last, once `incoming` has come. With the ID of one already
 * there: work going on that moves on (progress on both) is updated in place,
 * read or not, banner or not, so that a tick of progress is no news; anything
 * else is news again: newest, unread, and a banner.
 */
export function receive<T extends Kept>(list: T[], incoming: Omit<T, 'at' | 'read' | 'banner'>, now: number): T[] {
  const was = list.find((n) => n.id === incoming.id);
  if (was && was.progress !== undefined && incoming.progress !== undefined) {
    return list.map((n) => (n === was ? ({ ...incoming, at: was.at, read: was.read, banner: was.banner } as T) : n));
  }
  const fresh = { ...incoming, at: now, read: false, banner: true } as T;
  return capHistory(limitBanners([...list.filter((n) => n !== was), fresh]));
}

/** Only the newest `MAX_BANNERS` stay banners; the others are under the bell already. */
export function limitBanners<T extends Kept>(list: T[]): T[] {
  let left = MAX_BANNERS;
  const keep = new Set<T>();
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].banner && left > 0) {
      keep.add(list[i]);
      left--;
    }
  }
  return list.map((n) => (n.banner && !keep.has(n) ? { ...n, banner: false } : n));
}

/**
 * The oldest read ones go first, past `HISTORY`; unread ones go past
 * `HISTORY_HARD`, oldest first. Work going on is never dropped.
 */
export function capHistory<T extends Kept>(list: T[], max = HISTORY, hard = HISTORY_HARD): T[] {
  let over = list.length - max;
  if (over <= 0) return list;
  const dropped = new Set<T>();
  for (const n of list) {
    if (over <= 0) break;
    if (n.read && !isOngoing(n)) {
      dropped.add(n);
      over--;
    }
  }
  let still = list.length - dropped.size - hard;
  for (const n of list) {
    if (still <= 0) break;
    if (!dropped.has(n) && !isOngoing(n)) {
      dropped.add(n);
      still--;
    }
  }
  return dropped.size ? list.filter((n) => !dropped.has(n)) : list;
}

/** The banners on screen, newest first. */
export function bannersOf<T extends Kept>(list: T[]): T[] {
  return list.filter((n) => n.banner).reverse().slice(0, MAX_BANNERS);
}

export function unreadCount(list: Kept[]): number {
  return list.filter((n) => !n.read).length;
}

/** All read and under the bell; the same list when nothing changes. */
export function markAllRead<T extends Kept>(list: T[]): T[] {
  return list.some((n) => !n.read || n.banner) ? list.map((n) => (n.read && !n.banner ? n : { ...n, read: true, banner: false })) : list;
}

/** The banner's time is up: it goes under the bell, still unread. */
export function endBanner<T extends Kept>(list: T[], id: string): T[] {
  return list.some((n) => n.id === id && n.banner) ? list.map((n) => (n.id === id ? { ...n, banner: false } : n)) : list;
}

/** "Clear all": everything but the work going on. */
export function clearAll<T extends Kept>(list: T[]): T[] {
  return list.filter(isOngoing);
}

/** How long a banner stays: longer with something to decide or read, longest for an error. */
export function bannerMs(n: { kind: string; action?: unknown }): number {
  if (n.kind === 'error') return 12_000;
  return n.action ? 8_000 : 5_000;
}

/** "now", "2 min ago", "3 h ago", "yesterday", "4 days ago". */
export function relativeTime(at: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** A press that moved this far sideways, more than up or down, is a swipe (not a scroll, not a click). */
export const SWIPE_START_PX = 8;

export function swipeStarts(dx: number, dy: number): boolean {
  return Math.abs(dx) >= SWIPE_START_PX && Math.abs(dx) > Math.abs(dy);
}

/** A swipe let go this far sideways dismisses: a third of the card, at least 80px; less springs back. */
export function swipeDismisses(dx: number, width: number): boolean {
  return Math.abs(dx) >= Math.max(80, width / 3);
}

/**
 * The bell's ring while work goes on: the average of what has a progress,
 * `null` when work goes on but none says how far (a dot), `undefined` when
 * there is none.
 */
export function workProgress(items: { kind: string; progress?: number }[]): number | null | undefined {
  const ongoing = items.filter(isOngoing);
  if (ongoing.length === 0) return undefined;
  const known = ongoing.map((n) => n.progress).filter((p): p is number => p !== undefined);
  if (known.length === 0) return null;
  return Math.min(1, Math.max(0, known.reduce((sum, p) => sum + p, 0) / known.length));
}
