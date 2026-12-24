import { jsonrepair } from 'jsonrepair';

/**
 * Parses a model's JSON reply. Small local models slip: a markdown fence, a
 * sentence before or after the object, a trailing comma, an unclosed bracket
 * when the reply ran out of tokens ("Expected ']'"). The object is taken from
 * the first { to the last }, and if it still doesn't parse it is repaired
 * (jsonrepair closes what was left open and drops what doesn't belong);
 * what reads it checks the content anyway.
 */
export function parseModelJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch (first) {
    const start = cleaned.search(/[{[]/);
    // No object at all (a refusal, a sentence): nothing to repair.
    if (start < 0) throw first;
    const end = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
    const body = cleaned.slice(start, end > start ? end + 1 : undefined);
    try {
      return JSON.parse(body) as T;
    } catch {
      // Cut off mid-way: everything from the first brace, repaired.
      return JSON.parse(jsonrepair(cleaned.slice(start))) as T;
    }
  }
}
