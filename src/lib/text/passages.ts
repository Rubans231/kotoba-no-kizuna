/** Finding the parts of long texts that matter for a question, without a model. */

export interface Passage<T> {
  source: T;
  text: string;
}

const PASSAGE_CHARS = 900;

/** Splits at lines, and lines that are too long at sentences. */
export function splitPassages(text: string, size = PASSAGE_CHARS): string[] {
  const pieces = text
    .split('\n')
    .flatMap((line) => (line.length <= size ? [line] : (line.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [line])))
    .flatMap((piece) => (piece.length <= size ? [piece] : (piece.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [])));
  const passages: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length > size) {
      passages.push(current.trim());
      current = '';
    }
    current += current ? `\n${piece}` : piece;
  }
  passages.push(current.trim());
  return passages.filter(Boolean);
}

const STOP_WORDS = new Set(
  'a an and are as at be but by can did do does for from had has have how i if in is it its me my of on or our so that the their them then there these they this to was we were what when where which who why will with you your tell about explain keep far find good help want need word words card cards learn learned learning know today week please show give'.split(' '),
);

/** Enough for greeting, greetings and greeted to be the same. */
function stem(word: string): string {
  if (word.length <= 4) return word;
  const singular = word.replace(/(ies|es|s)$/, '');
  return singular.length > 4 ? singular.replace(/(ing|ed|e|y)$/, '') : singular;
}

/**
 * Words for scripts with spaces, without endings; pairs of characters for
 * those without.
 */
export function terms(text: string): string[] {
  const result: string[] = [];
  for (const [run] of text.toLowerCase().normalize('NFKC').matchAll(/[\p{L}\p{N}]+/gu)) {
    for (const [part] of run.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu)) {
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(part)) {
        if (part.length === 1) result.push(part);
        for (let i = 0; i + 1 < part.length; i++) result.push(part.slice(i, i + 2));
      } else if (!STOP_WORDS.has(part)) {
        result.push(stem(part));
      }
    }
  }
  return result;
}

/** The passages that fit the question best (BM25), best first. Those without any shared word are left out. */
export function rankPassages<T>(passages: Passage<T>[], question: string, count: number): Passage<T>[] {
  const wanted = [...new Set(terms(question))];
  if (wanted.length === 0 || passages.length === 0) return [];
  const indexed = passages.map((passage) => {
    const counts = new Map<string, number>();
    const all = terms(passage.text);
    for (const term of all) counts.set(term, (counts.get(term) ?? 0) + 1);
    return { passage, counts, length: all.length };
  });
  const average = indexed.reduce((sum, p) => sum + p.length, 0) / indexed.length || 1;
  const weights = wanted.map((term) => {
    const containing = indexed.filter((p) => p.counts.has(term)).length;
    return Math.log(1 + (indexed.length - containing + 0.5) / (containing + 0.5));
  });
  return indexed
    .map(({ passage, counts, length }) => ({
      passage,
      score: wanted.reduce((sum, term, i) => {
        const n = counts.get(term) ?? 0;
        return sum + (weights[i] * n * 2.2) / (n + 1.2 * (0.25 + (0.75 * length) / average));
      }, 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ passage }) => passage);
}

/** As much of a long text as fits: the parts that answer the question, in their original order. */
export function excerpt(text: string, question: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const passages = splitPassages(text).map((passage, source) => ({ source, text: passage }));
  const best = [...rankPassages(passages, question, passages.length), ...passages];
  const chosen = new Map<number, string>();
  let length = 0;
  for (const { source, text: passage } of best) {
    if (chosen.has(source)) continue;
    if (length + passage.length > maxChars) break;
    chosen.set(source, passage);
    length += passage.length + 5;
  }
  if (chosen.size === 0) return best[0].text.slice(0, maxChars);
  return [...chosen].sort(([a], [b]) => a - b).map(([, passage]) => passage).join('\n...\n');
}
