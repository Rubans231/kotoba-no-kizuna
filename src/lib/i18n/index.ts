import { useBoundStore } from '../../store/useBoundStore';
import { languageOf } from './languages';
import { translate } from './messages';

export const uiLanguage = (): string => useBoundStore.getState().settings.language.ui;

/** For code that is not a component. Components use `useT`, which re-renders when the language changes. */
export const tr = (key: string, vars?: Record<string, string>): string => translate(uiLanguage(), key, vars);

export function useT(): (key: string, vars?: Record<string, string>) => string {
  const code = useBoundStore((s) => s.settings.language.ui);
  return (key, vars) => translate(code, key, vars);
}

/** The code of the language the model writes to the player in. */
export const modelLanguage = (): string => useBoundStore.getState().settings.language.model || 'en';

/** The name of a page in the language of the interface. */
export const pageName = (tab: string, fallback: string): string => {
  const key = `page.${tab}`;
  const text = tr(key);
  return text === key ? fallback : text;
};

/**
 * One line for the prompts of everything the model writes to the player. Empty for English, which is
 * what the prompts are written in. `chat` leaves out the languages the chat's answer format cannot hold.
 */
export function replyLanguage(options: { chat?: boolean } = {}): string {
  const code = useBoundStore.getState().settings.language.model;
  if (!code || code === 'en') return '';
  const language = languageOf(code);
  if (options.chat && !language.chatSafe) return '';
  return `The student reads ${language.english}. Write everything that is meant for the student, explanations, feedback and translations, in ${language.english}, unless a rule above says to use another language.`;
}
