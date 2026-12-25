/**
 * How loud her voice and the microphone are right now, 0 to 1 (RMS).
 *
 * Kept out of the store on purpose: the backend sends the voice level every
 * 25 ms and the microphone's every 90 ms, and every store update runs every
 * selector of every mounted component. Only the lips, her nods and the mic
 * ring need them, and they subscribe here.
 */

type Listener = (level: number) => void;

export interface Level {
  get(): number;
  set(level: number): void;
  /** Calls `listener` on every change; returns the unsubscribe. */
  subscribe(listener: Listener): () => void;
}

export function createLevel(): Level {
  let current = 0;
  const listeners = new Set<Listener>();
  return {
    get: () => current,
    set(level) {
      if (level === current) return;
      current = level;
      for (const listener of listeners) listener(level);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Her voice, for the lips (src/lib/characterMotion.ts) and her nods. */
export const voiceLevel = createLevel();

/** The microphone, for the ring around the mic buttons while listening. */
export const micLevel = createLevel();
