export interface Voice {
  /** A speaker of the model (src/data/voices.ts). */
  speaker: string;
  /** How the character talks, in words. */
  style: string;
}

export interface VoiceSettings {
  /** Speak replies in the open chat as they arrive. */
  autoRead: boolean;
  /** Whether the chat has a switch for that. Without one, it is off. */
  autoReadSwitch: boolean;
  /** 0 to 1. */
  volume: number;
  /** The player's choices, by character ID. */
  voices: Record<string, Voice>;
}

/** One line for the backend to speak. */
export interface SpokenLine {
  text: string;
  speaker: string;
  language: string;
  delivery: string;
  seed: number;
}
