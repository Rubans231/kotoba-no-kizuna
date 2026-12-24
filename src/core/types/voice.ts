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
  /** How fast voices speak, 0.75 to 1.5: stretched in time, the pitch kept (src-tauri/src/audio.rs). */
  speed: number;
  /** The player's choices, by character ID. */
  voices: Record<string, Voice>;
  /** What the player speaks into the microphone, like "ja". Empty: recognized each time. */
  inputLanguage: string;
  /**
   * Let each line be said with its own feeling (teasing, sad, tipsy), told
   * to the voice model. Off: every line of a character gets the same
   * direction, because the model lets a direction change the voice itself,
   * not only its mood; the feeling is in the words.
   */
  expressive: boolean;
  /** The microphone doesn't hear the speakers, so a conversation can listen while the companion speaks, and she can be interrupted. */
  headphones: boolean;
}

/** One line for the backend to speak. */
export interface SpokenLine {
  text: string;
  speaker: string;
  language: string;
  delivery: string;
  seed: number;
}
