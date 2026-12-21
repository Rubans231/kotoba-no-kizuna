/** Languages the player can pick for the interface and for what the model writes to them. */
export interface LanguageOption {
  code: string;
  /** In its own language. */
  name: string;
  /** In English, for prompts. */
  english: string;
  /** The interface has a translation (src/lib/i18n/messages.ts). Without one it stays English. */
  ui: boolean;
  /**
   * The chat's JSON grammar bans Japanese characters in its English-only fields (AGENTS.md),
   * so the model cannot answer in these there. Everywhere else it can.
   */
  chatSafe: boolean;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', english: 'English', ui: true, chatSafe: true },
  { code: 'ja', name: '日本語', english: 'Japanese', ui: true, chatSafe: false },
  { code: 'es', name: 'Español', english: 'Spanish', ui: true, chatSafe: true },
  { code: 'fr', name: 'Français', english: 'French', ui: true, chatSafe: true },
  { code: 'de', name: 'Deutsch', english: 'German', ui: true, chatSafe: true },
  { code: 'pt', name: 'Português', english: 'Portuguese', ui: false, chatSafe: true },
  { code: 'it', name: 'Italiano', english: 'Italian', ui: false, chatSafe: true },
  { code: 'ko', name: '한국어', english: 'Korean', ui: false, chatSafe: true },
  { code: 'zh', name: '中文', english: 'Chinese', ui: false, chatSafe: false },
  { code: 'ru', name: 'Русский', english: 'Russian', ui: false, chatSafe: true },
];

export const languageOf = (code: string): LanguageOption => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
