export interface AppSettings {
  /** Experimental: train a LoRA per character and draw her with it instead of her reference images. */
  loraEnabled: boolean;
  /** Set by the pause button; survives a restart. */
  loraPaused: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  loraEnabled: false,
  loraPaused: false,
};
