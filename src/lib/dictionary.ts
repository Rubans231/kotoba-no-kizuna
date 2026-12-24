import { invoke } from '@tauri-apps/api/core';
import type { NativeToken, Word } from './text/japanese';
import { toWords } from './text/japanese';

export interface DictionaryEntry {
  form: string;
  reading: string;
  wordClass: string;
  senses: string[];
}

const CACHE_SIZE = 500;

/** Remembers answers that can't change, up to a limit. */
function cached<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (key) => {
    let value = cache.get(key);
    if (!value) {
      value = load(key);
      value.catch(() => cache.delete(key));
      cache.set(key, value);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
    }
    return value;
  };
}

/** A Japanese text as words. */
export const splitWords = cached(async (text) => toWords(text, await invoke<NativeToken[]>('tokenize_japanese_text', { text })));

const lookUp = cached(async (word) => (await invoke<DictionaryEntry[][]>('look_up_words', { words: [word] }))[0]);

/** The entry that fits the word as it is used: by reading, then by kind. */
export function chooseEntry(word: Word, entries: DictionaryEntry[]): DictionaryEntry | null {
  const score = (entry: DictionaryEntry) =>
    (word.surface === word.base && entry.reading === word.reading ? 2 : 0) +
    (word.kind !== 'other' && (entry.wordClass.includes(word.kind) || (word.kind === 'verb' && entry.wordClass.includes('takes suru'))) ? 1 : 0);
  return entries.reduce<DictionaryEntry | null>((best, entry) => (!best || score(entry) > score(best) ? entry : best), null);
}

export async function lookUpWord(word: Word): Promise<DictionaryEntry | null> {
  const byBase = await lookUp(word.base);
  return chooseEntry(word, byBase.length > 0 ? byBase : await lookUp(word.surface));
}
