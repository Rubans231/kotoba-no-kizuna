/**
 * In a language subject the teacher writes in the language being learned and then, after
 * this line, the same thing in English. The text is stored whole; the page shows or hides
 * the English, and the voice reads only the part before it.
 */
export const ENGLISH_MARKER = '=== ENGLISH ===';

const MARKER = /[*_>\s-]*={2,}\s*english(?:\s+translation)?\s*={2,}[*_\s]*/i;

export interface Split {
  /** What is said in the language being taught (all of it, for any other subject). */
  main: string;
  /** The English; empty when the teacher gave none. */
  english: string;
}

export function splitTranslation(text: string): Split {
  const m = MARKER.exec(text);
  if (!m) return { main: text.trim(), english: '' };
  return { main: text.slice(0, m.index).trim(), english: text.slice(m.index + m[0].length).trim() };
}

/** Only what is in the language being taught. */
export function mainText(text: string): string {
  return splitTranslation(text).main;
}
