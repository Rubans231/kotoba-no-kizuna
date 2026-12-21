import { useSyncExternalStore } from 'react';

const KEY = 'kotoba.lecture.english';
const listeners = new Set<() => void>();
const read = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
};

/** Whether the English under a language lecture or homework is shown. On by default; kept across restarts. */
export function useEnglishShown(): [boolean, (on: boolean) => void] {
  const shown = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
  );
  const set = (on: boolean) => {
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      /* private mode: lasts until reload */
    }
    listeners.forEach((l) => l());
  };
  return [shown, set];
}
