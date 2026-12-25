/**
 * How much of one text's wording is in another: for checking what the model
 * says about the player's message against the message itself. Japanese and
 * Chinese have no spaces, so they count by pairs of characters; other
 * languages by words of 3 letters or more. Punctuation and width don't count.
 */

const CJK = /[぀-ヿ㐀-䶿一-鿿]/;

function units(text: string): string[] {
  const plain = text.normalize('NFKC').toLowerCase();
  const found: string[] = [];
  // Runs of Japanese/Chinese script, as pairs of characters.
  for (const run of plain.match(/[぀-ヿ㐀-䶿一-鿿]+/g) ?? []) {
    if (run.length === 1) found.push(run);
    for (let i = 0; i + 1 < run.length; i++) found.push(run.slice(i, i + 2));
  }
  // Everything else, as words.
  for (const word of plain.split(/[^\p{L}\p{N}]+/u)) {
    if (word.length >= 3 && !CJK.test(word)) found.push(word);
  }
  return found;
}

/** The share of `part`'s wording found in `whole`, 0 to 1; 0 when `part` has none. Pure. */
export function overlap(part: string, whole: string): number {
  const mine = units(part);
  if (mine.length === 0) return 0;
  const theirs = new Set(units(whole));
  return mine.filter((unit) => theirs.has(unit)).length / mine.length;
}
