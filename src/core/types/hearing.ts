/** How the microphone is used: one message at a time, or a spoken conversation. */
export type ListenMode = 'hold' | 'conversation';

/** From the backend's `hearing` event (src-tauri/src/main.rs). */
export type HearingEvent =
  | { kind: 'level'; level: number }
  | { kind: 'speaking' }
  /** A pause between phrases, after `spokenMs` of speech: not the end (conversation only). */
  | { kind: 'pause'; spokenMs: number }
  /** The player talked over the companion, who has been stopped. */
  | { kind: 'interrupted' }
  /** What was said, `spokenMs` long, is being written down. */
  | { kind: 'transcribing'; spokenMs: number }
  | { kind: 'heard'; text: string }
  | { kind: 'nothing' }
  | { kind: 'error'; message: string }
  | { kind: 'ended'; problem: string | null };

export interface Listening {
  conversationId: string;
  mode: ListenMode;
  /** listening: waiting for speech; hearing: the player speaks; transcribing: writing it down. */
  state: 'listening' | 'hearing' | 'transcribing';
}
