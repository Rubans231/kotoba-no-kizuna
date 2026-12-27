import { LANGUAGE_NAMES } from '../core/types/subject';

/**
 * Immersion: in a language subject, whatever a character says is in the
 * language being learned, at the learner's level, with how it is read (kana
 * for Japanese, pinyin for Chinese) and what it means in English kept beside
 * it, as the stories and the city's people do. The app's own interface stays
 * in English, and so does everything for a subject that isn't a language.
 *
 * Pure: the rules for the prompts, and the checks on what comes back.
 */

/** Something said: as said, how it is read (Japanese, Chinese), and what it means in English. */
export interface Said {
  say: string;
  reading?: string;
  meaning?: string;
}

/** Languages whose lines come with a reading: kana for Japanese, pinyin for Chinese. */
export const READ_ALOUD: Record<string, string> = {
  ja: 'the whole line in hiragana and katakana only, no kanji, exactly as it is read',
  zh: 'the whole line in pinyin with tone marks',
};

/** The letters of languages with a script of their own, to tell whether a line is in it. */
const SCRIPTS: Record<string, RegExp> = {
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  zh: /\p{Script=Han}/u,
  ko: /\p{Script=Hangul}/u,
  ru: /\p{Script=Cyrillic}/u,
  ar: /\p{Script=Arabic}/u,
  hi: /\p{Script=Devanagari}/u,
};

/** Everyday words only English has, among the languages that are learned in Latin letters. */
const ENGLISH = new Set('the and you your we they this that with have has what when where which would could should there because about it\'s i\'m don\'t let\'s are is was were'.split(' '));

/**
 * Whether a text is written in a language. With a script of its own, most of
 * its letters are of it: an English sentence with お辞儀 in it, or with romaji,
 * isn't Japanese. In Latin letters, it isn't plainly English. Pure.
 */
export function inLanguage(text: string, language: string): boolean {
  const script = SCRIPTS[language];
  if (script) {
    const own = [...text].filter((c) => script.test(c)).length;
    // A letter of a syllabary or a character says more than a Latin one: names and brand names are fine.
    const weight = language === 'ja' || language === 'zh' || language === 'ko' ? 2 : 1;
    return own > 0 && own * weight >= (text.match(/\p{Script=Latin}/gu)?.length ?? 0);
  }
  if (!language || language === 'en') return true;
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  const english = words.filter((w) => ENGLISH.has(w)).length;
  return english < 2 || english < words.length * 0.2;
}

/**
 * Whether a reply meant to be in a language slipped into English: it has
 * words, and they aren't in the language (inLanguage). Pure.
 */
export function slippedIntoEnglish(text: string, language: string): boolean {
  if (!language) return false;
  return /\p{L}{2,}/u.test(text) && !inLanguage(text, language);
}

/** Of some lines, whether enough are in the language (small models slip back into English). Pure. */
export function mostlyInLanguage(lines: string[], language: string, share = 0.7): boolean {
  if (!language || lines.length === 0) return true;
  return lines.filter((l) => inLanguage(l, language)).length >= lines.length * share;
}

/** So that a manner of speaking doesn't become a tic: for every prompt that writes what a character says. */
export const NO_TICS =
  'A way of speaking is a manner, not a catchphrase: show it in what is said and how, never by repeating a word. No two lines or turns begin with the same word or sound (not "Really...", "本当に…", "もう、" again and again); at most one pet phrase in all of it. No words in romaji or in another language for colour, and never a line followed by its own translation.';

/** Levels at which lines are kept very short and simple. */
export const FIRST_STEPS = /begin|n5|n4|a1|a2|hsk ?[12]\b|novice|elementary/i;

export const languageName = (code: string): string => LANGUAGE_NAMES[code] ?? code;

/**
 * How a character's words are written in a language subject: in the
 * language, in its own script, at the learner's level. One line for a prompt.
 */
export function levelRule(code: string, level: string): string {
  const language = languageName(code);
  return `Everything she says is in ${language}, in its own script${code === 'ja' ? ' (never romaji)' : ''}, never in English, ${levelWords(level)}.`;
}

/** What the learner's level asks of the words: "for a learner at level ...". */
export function levelWords(level: string): string {
  const at = level || 'beginner';
  return `for a learner at level "${at}": words and grammar simple enough for that level, everyday words${FIRST_STEPS.test(at) ? ', very short and simple sentences' : ''}`;
}

/**
 * The rules for lines written as {"say", "reading", "meaning"}: what each
 * holds, for a language. Empty for English (a subject that isn't a language).
 */
export function saidRules(code: string, level: string): string {
  if (!code) return '';
  const language = languageName(code);
  const reading = READ_ALOUD[code];
  return [
    `- ${levelRule(code, level)}`,
    `- "say": as she says it, in ${language}.`,
    reading ? `- "reading": ${reading}.` : '',
    `- "meaning": what it means, in natural English. English goes only there.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** How one line looks in the JSON asked for: with its reading and meaning in a language, a plain string otherwise. */
export function saidShape(code: string): string {
  if (!code) return '"..."';
  return `{"say": "in ${languageName(code)}",${READ_ALOUD[code] ? ' "reading": "...",' : ''} "meaning": "in English"}`;
}

const plain = (value: unknown, max: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** A line without quotes around the whole of it (models like to quote what she says). */
const clean = (value: unknown, max: number): string => {
  const line = plain(value, max + 2);
  const quoted = /^["“「『](.*)["”」』]$/u.exec(line);
  return (quoted && !/["“”「」『』]/u.test(quoted[1]) ? quoted[1].trim() : line).slice(0, max);
};

/** How a line is read, for the languages that have one: not the line again, and for Japanese, only kana. Pure. */
export function readingFor(value: unknown, said: string, code: string, max = 480): string {
  const reading = READ_ALOUD[code] ? plain(value, max) : '';
  if (!reading || reading === said) return '';
  return code === 'ja' && /\p{Script=Han}/u.test(reading) ? '' : reading;
}

/**
 * A line from what the model wrote: {"say", "reading", "meaning"}, or a plain
 * string. In a language, a line not in it (for a script that can be checked)
 * is none; its reading and meaning are kept only when they are one. For
 * English, the line alone. Null for nothing. Pure.
 */
export function toSaid(raw: unknown, code: string, max = 120): Said | null {
  const object = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const say = clean(object ? (object.say ?? object.text ?? object.line) : raw, max);
  if (!say) return null;
  if (!code) return { say };
  if (!inLanguage(say, code)) return null;
  const reading = object ? readingFor(object.reading, say, code, max * 3) : '';
  const meaning = object ? clean(object.meaning ?? object.english ?? object.translation, max * 2) : '';
  return { say, ...(reading && { reading }), ...(meaning && meaning !== say && { meaning }) };
}

/** A line saved as a plain string (from before lines had a reading and meaning), or as one. Pure. */
export function asSaid(value: unknown): Said | null {
  if (typeof value === 'string') return value ? { say: value } : null;
  if (value && typeof value === 'object' && typeof (value as Said).say === 'string' && (value as Said).say) return value as Said;
  return null;
}

/** What to tell a model whose reply slipped into English, to try again. */
export function inTheLanguage(code: string): string {
  const language = languageName(code);
  return `Your reply was in English. Say it again in ${language}, in ${language} script${code === 'ja' ? ' (kana and kanji, never romaji)' : ''}, at the learner's level; English goes only in the translation.`;
}
