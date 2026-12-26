import { parseModelJson } from '../../../modelJson';

/**
 * A small local model asked for JSON sometimes just talks: 「あ、そうなんだ！」
 * instead of {"say": …}. Asked once more, it usually gets the shape right;
 * if it still doesn't, its plain words are its answer (they are what it
 * meant to say), with no meaning or action. Never an error in the player's
 * face. Pure, but for the asking.
 */

export const ONCE_MORE = 'Your last answer was not in the JSON shape asked for. Say the same thing again, as JSON only, in that shape.';

/** Plain words from a model, as a line: the fences and quotes it may add taken off; null if there is nothing. Pure. */
export function plainWords(raw: string): string | null {
  const text = raw
    .trim()
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```$/, '')
    .trim()
    .replace(/^["“「]|["”」]$/g, '')
    .trim();
  if (!text || text.startsWith('{') || text.startsWith('[')) return null;
  return text.slice(0, 300);
}

/**
 * Asks (`ask(null)`), reads the reply's shape with `read`; if it isn't
 * there, asks once more (`ask(ONCE_MORE)`); at last, `plain` makes a reply
 * of its plain words. Null only if there are no words at all.
 */
export async function askInShape<T>(ask: (again: string | null) => Promise<string>, read: (raw: unknown) => T | null, plain: (text: string) => T): Promise<T | null> {
  const tryRead = (raw: string): T | null => {
    try {
      return read(parseModelJson(raw));
    } catch {
      return null;
    }
  };
  const first = await ask(null);
  const shaped = tryRead(first);
  if (shaped) return shaped;
  const second = await ask(ONCE_MORE);
  const again = tryRead(second);
  if (again) return again;
  const words = plainWords(second) ?? plainWords(first);
  return words ? plain(words) : null;
}
