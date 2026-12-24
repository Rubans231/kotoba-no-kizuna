import { invoke } from '@tauri-apps/api/core';
import type { CardContent } from '../core/types/study';
import { parseModelJson } from './modelJson';

/** How much text fits in one request next to the cards it produces. */
const CHUNK_CHARS = 6000;

/** Splits at paragraph ends where possible. */
export function splitMaterial(text: string, size = CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > size) {
    const paragraph = rest.lastIndexOf('\n', size);
    const sentence = Math.max(rest.lastIndexOf('. ', size), rest.lastIndexOf('。', size)) + 1;
    const end = paragraph > size / 2 ? paragraph : sentence > size / 2 ? sentence : size;
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Models like to fill the reading with something even when there is nothing to read differently. */
export function usefulReading(front: string, reading: string): string {
  const nonLatin = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(front);
  return nonLatin ? reading.trim() : '';
}

// The rules are the usual advice for cards that stay in memory: one fact per
// card, answers short enough to recall in full, questions with one answer.
export function buildPrompt(topic: string, fromMaterial: boolean, count: number, avoid: string[]): string {
  return `You write flashcards for spaced repetition. Topic: ${topic}.
${
  fromMaterial
    ? "Use only facts from the user's material. Leave out anything you are not sure the material says."
    : 'Use well-established facts only. Leave out anything you are not certain of.'
}
Write up to ${count} cards, most important first. Rules:
- One fact per card. Split lists and long definitions into several cards.
- front: a specific question or term that has exactly one right answer.
- reading: how to pronounce the front, only when it is in a script that needs it (for Japanese, hiragana). Otherwise an empty string.
- back: the answer in English, as short as possible, at most 12 words.
- notes: one sentence of context or an example that helps to understand it, or an empty string.
- When teaching a language, the front is the word or phrase in that language and the back is its meaning.
${avoid.length > 0 ? `Already covered, do not repeat: ${avoid.slice(0, 80).join('; ')}` : ''}
Respond with ONLY the JSON object.`;
}

/**
 * Has the local model write cards from the given material, or from what it
 * knows about the topic when there is none. The player checks them before they
 * are added. `onProgress` gets the cards so far after each part of the material.
 */
export async function generateCards(
  request: { topic: string; material: string; count: number; existingFronts: string[] },
  onProgress: (cards: CardContent[], done: number, total: number) => void,
): Promise<CardContent[]> {
  const chunks = splitMaterial(request.material);
  const parts = chunks.length > 0 ? chunks : [''];
  const perPart = Math.min(20, Math.max(1, Math.ceil(request.count / parts.length)));
  const seen = new Set(request.existingFronts.map((front) => front.trim()));
  const cards: CardContent[] = [];

  for (const [i, part] of parts.entries()) {
    const raw = await invoke<string>('generate_flashcards', {
      systemPrompt: buildPrompt(request.topic, part !== '', perPart, [...seen]),
      material: part || `Write the cards about: ${request.topic}`,
    });
    const parsed = parseModelJson<{ cards: { front: string; reading: string; back: string; notes: string }[] }>(raw);
    for (const card of parsed.cards) {
      const front = card.front.trim();
      if (!front || !card.back.trim() || seen.has(front)) continue;
      seen.add(front);
      cards.push({ front, reading: usefulReading(front, card.reading), back: card.back.trim(), notes: card.notes.trim(), mnemonic: '', tags: [] });
    }
    onProgress([...cards], i + 1, parts.length);
  }
  return cards;
}
