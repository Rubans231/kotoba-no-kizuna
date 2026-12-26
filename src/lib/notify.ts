import { useBoundStore } from '../store/useBoundStore';
import type { Notification } from '../store/slices/createNotificationSlice';

/**
 * Tells the player about something that happened elsewhere in the app. With an
 * ID, it replaces an earlier one about the same thing (work with a `progress`
 * moves on quietly, without a new banner). It shows as a banner, then waits
 * under the bell until it is dismissed. Off in Settings, except
 * for errors.
 */
export function notify(notification: Omit<Notification, 'id'> & { id?: string }): void {
  const { settings, addNotification } = useBoundStore.getState();
  if (!settings.notifications && notification.kind !== 'error') return;
  addNotification({ id: crypto.randomUUID(), ...notification });
}
