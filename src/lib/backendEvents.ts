import { listen } from '@tauri-apps/api/event';

const followed = new Map<string, Promise<void>>();

/**
 * Handles a backend event for as long as the app runs. Asking again does
 * nothing: React runs startup twice in development (StrictMode), and a second
 * handler would do everything twice, such as writing down what was said.
 */
export function followEvent<T>(event: string, handle: (payload: T) => void): Promise<void> {
  let following = followed.get(event);
  if (!following) {
    following = listen<T>(event, ({ payload }) => handle(payload)).then(() => undefined);
    followed.set(event, following);
  }
  return following;
}
