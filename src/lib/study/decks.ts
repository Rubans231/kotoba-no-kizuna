import type { Deck, StudyOptions } from '../../core/types/study';

export type DeckMap = Record<string, Deck>;

export function childrenOf(decks: DeckMap, parentId: string | null): Deck[] {
  return Object.values(decks)
    .filter((deck) => (deck.parentId && decks[deck.parentId] ? deck.parentId : null) === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The deck and everything below it. Null means every deck. */
export function subtreeIds(decks: DeckMap, deckId: string | null): Set<string> {
  if (deckId === null) return new Set(Object.keys(decks));
  const ids = new Set([deckId]);
  for (const id of ids) for (const child of childrenOf(decks, id)) ids.add(child.id);
  return ids;
}

/** e.g. "Japanese › Kanji". */
export function deckPath(decks: DeckMap, deckId: string): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (let deck = decks[deckId]; deck && !seen.has(deck.id); deck = decks[deck.parentId ?? '']) {
    seen.add(deck.id);
    names.unshift(deck.name);
  }
  return names.join(' › ');
}

/** The defaults, changed by each deck from the top down to this one. */
export function resolveOptions(decks: DeckMap, deckId: string | null, defaults: StudyOptions): StudyOptions {
  const deck = deckId ? decks[deckId] : undefined;
  if (!deck) return defaults;
  return { ...resolveOptions(decks, deck.parentId, defaults), ...deck.options };
}
