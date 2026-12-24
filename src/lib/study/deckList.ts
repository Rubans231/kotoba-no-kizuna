import type { StudyCard } from '../../core/types/study';
import { childrenOf, subtreeIds } from './decks';
import type { DeckMap } from './decks';

export interface TagCount {
  tag: string;
  count: number;
}

/** The tags of cards, the most used first. */
export function tagCounts(cards: StudyCard[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const card of cards) for (const tag of card.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * The decks to show for a search and a tag, as a set of ids: a deck that
 * matches, and every deck above it, so that it can be found in the tree.
 * A deck matches by its name or description, or, with a tag, if one of its own
 * cards (not its subdecks') has it.
 */
export function visibleDecks(decks: DeckMap, cards: StudyCard[], query: string, tag: string | null): Set<string> | null {
  const text = query.trim().toLowerCase();
  if (!text && !tag) return null;
  const tagged = new Set(cards.filter((card) => tag && card.tags.includes(tag)).map((card) => card.deckId));
  const matches = (id: string) => {
    const deck = decks[id];
    const named = !text || deck.name.toLowerCase().includes(text) || deck.description.toLowerCase().includes(text);
    return named && (!tag || tagged.has(id));
  };
  const visible = new Set<string>();
  for (const id of Object.keys(decks)) {
    if (!matches(id)) continue;
    for (let deck = decks[id]; deck && !visible.has(deck.id); deck = decks[deck.parentId ?? '']) visible.add(deck.id);
  }
  return visible;
}

/** Every deck in the order of the tree, with how deep it is. */
export function flatten(decks: DeckMap, parentId: string | null = null, depth = 0): { id: string; depth: number }[] {
  return childrenOf(decks, parentId).flatMap((deck) => [{ id: deck.id, depth }, ...flatten(decks, deck.id, depth + 1)]);
}

export const cardsIn = (decks: DeckMap, cards: StudyCard[], deckId: string): StudyCard[] => {
  const ids = subtreeIds(decks, deckId);
  return cards.filter((card) => ids.has(card.deckId));
};
