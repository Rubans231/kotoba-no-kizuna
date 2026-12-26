import type { StateCreator } from 'zustand';
import { clearAll, endBanner, markAllRead, receive } from '../../lib/notificationCentre';

export interface Notification {
  /** A new one with the same ID replaces the old one. */
  id: string;
  /** `work`: something going on in the background. */
  kind: 'reward' | 'done' | 'message' | 'error' | 'work';
  title: string;
  text?: string;
  /** `keep`: the notification stays after the button is pressed. */
  action?: { label: string; run: () => void; keep?: boolean };
  /** Work going on: how far it is, 0 to 1. A new one with the same ID moves it on quietly (no banner). */
  progress?: number;
  /** Stays until it is dismissed or the work it shows is over. */
  lasting?: boolean;
}

/** A notification as kept in the notification centre. */
export interface KeptNotification extends Notification {
  /** When it came, in ms. */
  at: number;
  /** Seen in the notification centre. */
  read: boolean;
  /** Shown as a banner right now; after it, it waits under the bell. */
  banner: boolean;
}

export interface NotificationSlice {
  /**
   * Everything in the notification centre, newest last, until it is
   * dismissed (the last 50 or so; never saved: their buttons can't outlive
   * the app).
   */
  notifications: KeptNotification[];
  addNotification: (notification: Notification) => void;
  dismissNotification: (id: string) => void;
  /** Its banner's time is up: it goes under the bell. */
  endBanner: (id: string) => void;
  markNotificationsRead: () => void;
  /** All but the work going on. */
  clearNotifications: () => void;
}

export const createNotificationSlice: StateCreator<NotificationSlice> = (set) => ({
  notifications: [],
  addNotification: (notification) => set((s) => ({ notifications: receive(s.notifications, notification, Date.now()) })),
  dismissNotification: (id) => set((s) => (s.notifications.some((n) => n.id === id) ? { notifications: s.notifications.filter((n) => n.id !== id) } : s)),
  endBanner: (id) => set((s) => ({ notifications: endBanner(s.notifications, id) })),
  markNotificationsRead: () => set((s) => ({ notifications: markAllRead(s.notifications) })),
  clearNotifications: () => set((s) => ({ notifications: clearAll(s.notifications) })),
});
