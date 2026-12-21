import { describe, expect, it } from 'vitest';
import type { Deck, StudyCard } from '../../core/types/study';
import { flatten, tagCounts, visibleDecks } from './deckList';

const deck = (id: string, parentId: string | null, name = id, description = ''): Deck => ({ id, parentId, name, description, options: {}, createdAt: '' });
const card = (id: string, deckId: string, tags: string[]) => ({ id, deckId, tags }) as StudyCard;

const decks = Object.fromEntries([deck('jp', null, 'Japanese'), deck('kanji', 'jp', 'Kanji'), deck('verbs', 'jp', 'Verbs', 'Conjugation'), deck('stats', null, 'Statistics')].map((d) => [d.id, d]));
const cards = [card('1', 'kanji', ['n5', 'jlpt']), card('2', 'kanji', ['n5']), card('3', 'verbs', ['n4']), card('4', 'stats', [])];

describe('deck list', () => {
  it('counts tags, most used first', () => {
    expect(tagCounts(cards)).toEqual([{ tag: 'n5', count: 2 }, { tag: 'jlpt', count: 1 }, { tag: 'n4', count: 1 }]);
  });

  it('shows everything without a search', () => {
    expect(visibleDecks(decks, cards, '  ', null)).toBeNull();
  });

  it('finds by name or description, with the decks above', () => {
    expect([...visibleDecks(decks, cards, 'kanji', null)!].sort()).toEqual(['jp', 'kanji']);
    expect([...visibleDecks(decks, cards, 'conjug', null)!].sort()).toEqual(['jp', 'verbs']);
  });

  it('finds by a tag on a deck\'s own cards', () => {
    expect([...visibleDecks(decks, cards, '', 'n4')!].sort()).toEqual(['jp', 'verbs']);
    expect([...visibleDecks(decks, cards, 'verb', 'n5')!]).toEqual([]);
  });

  it('lists the tree in order with depth', () => {
    expect(flatten(decks)).toEqual([{ id: 'jp', depth: 0 }, { id: 'kanji', depth: 1 }, { id: 'verbs', depth: 1 }, { id: 'stats', depth: 0 }]);
  });
});
