/**
 * Models sometimes open a Japanese line with a sentence in Latin letters ("Aisatsu no gozaimasu."),
 * copying the way a character's speech style was written. It is neither Japanese nor English, and read
 * aloud it makes the voice change language. This finds such sentences so they can be dropped.
 */
const MORA = /^(?:(?:[kgsztdnhbpmrwyjf]|ch|sh|ts|ky|gy|ny|hy|by|py|my|ry)?y?[aiueo]|n(?![aiueo])|(?:[kstpgdbzhcm])(?=[kstpgdbzhcm]))+$/;

const stripMacrons = (word: string): string => word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A sentence made only of words that can be read as Japanese syllables, at least three of them. */
export function looksRomanized(sentence: string): boolean {
  const words = sentence.match(/[\p{L}']+/gu) ?? [];
  if (words.length < 3) return false;
  if (/[^\p{Script=Latin}\s'.,!?…"”“-]/u.test(sentence)) return false;
  return words.every((word) => MORA.test(stripMacrons(word).replace(/'/g, '')));
}

/**
 * The speech without its romanized sentences, when it has Japanese script elsewhere:
 * a line that is romaji from start to end is left alone.
 */
export function withoutRomaji(speech: string): string {
  if (!/[぀-ヿ㐀-鿿]/.test(speech)) return speech;
  const parts = speech.split(/(?<=[.!?。！？…])\s+/u);
  const kept = parts.filter((part) => !looksRomanized(part));
  return kept.length === parts.length || kept.length === 0 ? speech : kept.join(' ').trim();
}
