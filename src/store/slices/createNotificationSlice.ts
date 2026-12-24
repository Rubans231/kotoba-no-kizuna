import type { StateCreator } from 'zustand';

export interface Notification {
  /** A new one with the same ID replaces the old one. */
  id: string;
  kind: 'reward' | 'done' | 'message' | 'error';
  title: string;
  text?: string;
  action?: { label: string; run: () => void };
  /** Work going on: how far it is, 0 to 1. Stays until it is replaced or dismissed. */
  progress?: number;
}

export interface NotificationSlice {
  /** On screen right now, newest last. */
  notifications: Notification[];
  addNotification: (notification: Notification) => void;
  dismissNotification: (id: string) => void;
}

const MAX_SHOWN = 4;

export const createNotificationSlice: StateCreator<NotificationSlice> = (set) => ({
  notifications: [],
  addNotification: (notification) =>
    set((s) => ({ notifications: [...s.notifications.filter((n) => n.id !== notification.id), notification].slice(-MAX_SHOWN) })),
  dismissNotification: (id) => set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
});
