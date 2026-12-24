/** Keeping a conversation inside what the model can hold. */

/** For servers that don't tell. */
export const DEFAULT_CONTEXT = 4096;

/** A cautious guess: letters come in groups, Japanese and Chinese characters mostly one by one. */
export function estimateTokens(text: string): number {
  const wide = text.match(/[　-鿿가-힯＀-￯]/g)?.length ?? 0;
  return Math.ceil(wide * 1.1 + (text.length - wide) / 3.3) + 4;
}

/** The newest items that fit, in their original order. The last one is always kept. */
export function newestThatFit<T>(items: T[], textOf: (item: T) => string, tokens: number): T[] {
  let left = tokens;
  let from = items.length;
  while (from > 0) {
    left -= estimateTokens(textOf(items[from - 1]));
    if (left < 0 && from < items.length) break;
    from--;
  }
  return items.slice(from);
}

/** About how many characters of ordinary text fit in so many tokens. */
export function charsFor(tokens: number): number {
  return Math.max(0, Math.floor(tokens * 3));
}
