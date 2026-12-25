export interface Voice {
  /** A speaker of the model (src/data/voices.ts). */
  speaker: string;
  /** How the character talks, in words. */
  style: string;
}

/** How often she murmurs while listening (src/lib/voice/murmurs.ts). */
export type MurmurAmount = 'off' | 'sparing' | 'normal' | 'lively';

export interface VoiceSettings {
  /** Speak replies in the open chat as they arrive. */
  autoRead: boolean;
  /** Whether the chat has a switch for that. Without one, it is off. */
  autoReadSwitch: boolean;
  /** 0 to 1. */
  volume: number;
  /** How fast voices speak, 0.75 to 1.5: stretched in time, the pitch kept (src-tauri/src/audio.rs). */
  speed: number;
  /** The player's choices, by character ID. */
  voices: Record<string, Voice>;
  /** What the player speaks into the microphone, like "ja". Empty: recognized each time. */
  inputLanguage: string;
  /**
   * Each line is said with its feeling (teasing, sad, tipsy), told to the
   * voice model in a few words after her own manner, which stays the same.
   * Off: only her manner, the steadiest voice, but flatter.
   */
  feelings: boolean;
  /** The microphone doesn't hear the speakers, so a conversation can listen while the companion speaks, and she can be interrupted. */
  headphones: boolean;
  /** Her "mhm" and "うん" while the player talks (with headphones) and once they finish. */
  murmurs: MurmurAmount;
}

/** One line for the backend to speak. */
export interface SpokenLine {
  text: string;
  speaker: string;
  language: string;
  delivery: string;
  seed: number;
}
