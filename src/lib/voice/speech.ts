/** For a learner: slower than in a normal conversation, so that every word can be heard. */
export const LESSON_PACE = 'A little slower than usual, with every word clear, for someone learning the language.';
export const NATURAL_PACE = 'At a natural, conversational pace.';
/** Without it the voice can change its pitch or mood in the middle of a sentence. */
export const STEADY_VOICE = 'One steady, natural voice from start to end: the same pitch and mood throughout, like a real person talking.';

/** Without the parts of a direction that slow the speech down. */
function withoutSlowness(delivery: string): string {
  return delivery
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter((part) => part && !/\b(slow(ly|er)?|unhurried|leisurely|drawn[- ]out)\b/i.test(part))
    .join(', ');
}

/**
 * How a line is to be said: the character's manner, the moment's, and a pace
 * that suits the conversation. Only a language lesson is slower than normal.
 */
export function directions(style: string, delivery: string, lessonLanguage: string): string {
  const moment = lessonLanguage ? delivery.trim() : withoutSlowness(delivery);
  return [style.trim(), moment, lessonLanguage ? LESSON_PACE : NATURAL_PACE, STEADY_VOICE].filter(Boolean).join(' ');
}

/** What the model can be told to speak. */
const LANGUAGES = ['de', 'en', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'ru', 'zh'];
const SCRIPTS: [string, RegExp][] = [
  ['ja', /[぀-ヿ]/],
  ['ko', /[가-힯]/],
  ['ru', /[Ѐ-ӿ]/],
  ['zh', /[㐀-鿿]/],
];

/**
 * The language to speak a text in. The script decides where it can, so that an
 * English explanation in a Japanese lesson isn't read as Japanese.
 */
export function spokenLanguage(text: string, subjectLanguage: string): string {
  const script = SCRIPTS.find(([, letters]) => letters.test(text))?.[0];
  // Kanji alone are Japanese in a Japanese lesson.
  if (script === 'zh' && subjectLanguage === 'ja') return 'ja';
  if (script) return script;
  const hasOwnScript = SCRIPTS.some(([language]) => language === subjectLanguage);
  if (!subjectLanguage || hasOwnScript) return 'en';
  return LANGUAGES.includes(subjectLanguage) ? 'auto' : 'en';
}

/** Without what is only there to be seen. */
export function withoutDecoration(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '')
    // Stage directions: *waves*, （笑）
    .replace(/\*[^*\n]+\*(?!\*)/g, (found, at: number, whole: string) => (whole[at - 1] === '*' ? found : ''))
    .replace(/[（(](笑|爆笑|汗|泣|照|w+)[）)]/g, '')
    .replace(/[*_`#>|]/g, '')
    .replace(/\p{Extended_Pictographic}|\p{Regional_Indicator}|\ufe0f|\u200d/gu, '')
    .replace(/[♪♡♥★☆]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const MAX_CHARS = 160;
/** The first part is as short as a sentence; each next one may be this much longer than the one before. */
const GROWTH = 1.5;
const FIRST_ROOM = 50;

/**
 * The parts a text is spoken in. The first sentence is on its own, because the speech
 * starts when it is ready, and each part is made while the one before it plays, so a part
 * may only be a little longer than the last: a long second part would leave a silence.
 * Later sentences are joined while there is room, which sounds more natural.
 */
export function splitForSpeech(text: string): string[] {
  const sentences = withoutDecoration(text)
    .split(/(?<=[。！？!?…][」』”"）)]?)(?![。！？!?…」』”"）)])|(?<=\.["”)]?)\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
  const parts: string[] = [];
  for (const sentence of sentences) {
    const last = parts.length - 1;
    const room = last < 1 ? 0 : Math.min(MAX_CHARS, Math.max(FIRST_ROOM, parts[last - 1].length * GROWTH));
    if (last > 0 && parts[last].length + sentence.length < room) parts[last] += (/[　-鿿！？]$/.test(parts[last]) ? '' : ' ') + sentence;
    else parts.push(sentence);
  }
  return parts;
}
