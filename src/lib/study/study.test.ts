import { describe, expect, it } from 'vitest';
import { DEFAULT_STUDY_OPTIONS } from '../../core/types/study';
import type { Deck, ReviewEntry, StudyCard } from '../../core/types/study';
import { addDays, dayKey, longestStreak, streak } from './day';
import { resolveOptions } from './decks';
import { cardsForToday, nextCardId, sessionOrder, spread } from './queue';
import type { StudyData } from './queue';
import { formatInterval, LEECH_TAG, parseSteps, previewRatings } from './scheduler';
import { isRightAnswer, searchCards } from './search';
import { deckProgress, forecast, summarize } from './stats';

const NOW = new Date(2026, 5, 15, 12);
const TODAY = '2026-06-15';

function deck(id: string, parentId: string | null = null, options: Deck['options'] = {}): Deck {
  return { id, parentId, name: id, description: '', options, createdAt: '' };
}
function card(id: string, deckId: string, patch: Partial<StudyCard> = {}): StudyCard {
  return {
    id, deckId, front: id, reading: '', back: '', notes: '', mnemonic: '', tags: [], characterId: null, state: 'new',
    due: NOW.toISOString(), stability: 0, difficulty: 0, scheduledDays: 0, step: 0, reps: 0, lapses: 0, lastReview: null,
    suspended: false, buriedUntil: null, createdAt: id, updatedAt: '', ...patch,
  };
}
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const reviewCard = (id: string, deckId: string, patch: Partial<StudyCard> = {}) =>
  card(id, deckId, { state: 'review', stability: 10, difficulty: 5, scheduledDays: 10, reps: 3, lastReview: ago(10), ...patch });
function review(cardId: string, deckId: string, patch: Partial<ReviewEntry> = {}): ReviewEntry {
  return { id: cardId, cardId, deckId, day: TODAY, reviewedAt: '', rating: 3, stateBefore: 'new', durationMs: 6000, practice: false, ...patch };
}
function data(decks: Deck[], cards: StudyCard[], reviews: ReviewEntry[] = [], extraNew = {}): StudyData {
  return {
    decks: Object.fromEntries(decks.map((d) => [d.id, d])),
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
    reviews, defaults: DEFAULT_STUDY_OPTIONS, startHour: 4, extraNew,
  };
}
const many = (n: number, make: (id: string) => StudyCard, prefix = 'c') =>
  Array.from({ length: n }, (_, i) => make(`${prefix}${String(i).padStart(3, '0')}`));

describe('study days', () => {
  it('start at the chosen hour', () => {
    expect(dayKey(new Date(2026, 5, 16, 3, 59), 4)).toBe(TODAY);
    expect(dayKey(new Date(2026, 5, 16, 4), 4)).toBe('2026-06-16');
  });
  it('count a streak that today has not broken yet', () => {
    const days = new Set([1, 2, 3].map((n) => addDays(TODAY, -n)));
    expect(streak(days, TODAY, false)).toBe(3);
    expect(streak(new Set([...days, TODAY]), TODAY, false)).toBe(4);
    expect(streak(new Set([addDays(TODAY, -2)]), TODAY, false)).toBe(0);
    expect(streak(new Set(), TODAY, true)).toBe(0);
  });
  it('forgive one missed day a week', () => {
    const missing = (...gaps: number[]) =>
      new Set(Array.from({ length: 14 }, (_, n) => n).filter((n) => !gaps.includes(n)).map((n) => addDays(TODAY, -n)));
    expect(streak(missing(3), TODAY, true)).toBe(13);
    expect(streak(missing(3), TODAY, false)).toBe(3);
    expect(streak(missing(3, 5), TODAY, true)).toBe(4);
    expect(streak(missing(3, 10), TODAY, true)).toBe(12);
    expect(streak(missing(3, 4), TODAY, true)).toBe(3);
    expect(longestStreak(missing(3), false)).toBe(10);
  });
});

describe('options', () => {
  it('are inherited and overridden down the tree', () => {
    const { decks } = data([deck('a', null, { newPerDay: 5 }), deck('b', 'a', { typeAnswer: true })], []);
    expect(resolveOptions(decks, 'b', DEFAULT_STUDY_OPTIONS)).toMatchObject({ newPerDay: 5, typeAnswer: true, reviewsPerDay: 200 });
  });
});

describe("today's cards", () => {
  it('respect the daily limits, including what was already done', () => {
    const cards = [...many(30, (id) => card(id, 'a')), ...many(250, (id) => reviewCard(id, 'a'), 'r')];
    const today = cardsForToday(data([deck('a')], cards, [review('x', 'a'), review('y', 'a', { stateBefore: 'review' })]), NOW).a;
    expect([today.fresh.length, today.review.length]).toEqual([19, 199]);
    expect(today.fresh[0].id).toBe('c000');
  });
  it('cap subdecks by their parent and take from each in turn', () => {
    const cards = [...many(30, (id) => card(id, 'b'), 'b'), ...many(30, (id) => card(id, 'c'), 'c')];
    const today = cardsForToday(data([deck('a'), deck('b', 'a'), deck('c', 'a')], cards, [review('x', 'b')]), NOW);
    expect([today.a.fresh.length, today.b.fresh.length, today.c.fresh.length]).toEqual([19, 19, 20]);
    expect(today.a.fresh.slice(0, 4).map((c) => c.deckId)).toEqual(['b', 'c', 'b', 'c']);
  });
  it('leave out suspended, buried and future cards', () => {
    const cards = [
      card('s', 'a', { suspended: true }),
      card('b', 'a', { buriedUntil: new Date(NOW.getTime() + 1000).toISOString() }),
      reviewCard('f', 'a', { due: ago(-2) }),
      reviewCard('ok', 'a'),
    ];
    const today = cardsForToday(data([deck('a')], cards), NOW).a;
    expect([today.fresh.length, today.review.map((c) => c.id)]).toEqual([0, ['ok']]);
  });
  it('can add new cards for today only', () => {
    expect(cardsForToday(data([deck('a')], many(40, (id) => card(id, 'a')), [], { a: 10 }), NOW).a.fresh.length).toBe(30);
  });
  it('do not count practice', () => {
    expect(cardsForToday(data([deck('a')], many(40, (id) => card(id, 'a')), [review('x', 'a', { practice: true })]), NOW).a.fresh.length).toBe(20);
  });
});

describe('session order', () => {
  it('spreads new cards between reviews', () => {
    expect(spread<string | number>([1, 2, 3, 4, 5, 6], ['a', 'b'])).toEqual([1, 2, 'a', 3, 4, 'b', 5, 6]);
    expect(sessionOrder({ fresh: [card('n', 'a')], learning: [], review: [reviewCard('r', 'a')] }, { ...DEFAULT_STUDY_OPTIONS, mix: 'new_first' })).toEqual(['n', 'r']);
  });
  it('shows learning steps when due, or early if nothing else is left', () => {
    const inMinutes = (m: number) => card('l', 'a', { state: 'learning', due: new Date(NOW.getTime() + m * 60_000).toISOString() });
    expect(nextCardId(['x'], [inMinutes(-1)], NOW)).toBe('l');
    expect(nextCardId(['x'], [inMinutes(5)], NOW)).toBe('x');
    expect(nextCardId([], [inMinutes(5)], NOW)).toBe('l');
    expect(nextCardId([], [inMinutes(60)], NOW)).toBe(null);
  });
});

describe('scheduler', () => {
  it('follows the learning steps', () => {
    const first = previewRatings(card('n', 'a'), DEFAULT_STUDY_OPTIONS, NOW);
    expect([first[1], first[3]].map((c) => formatInterval(c.due, NOW))).toEqual(['1m', '10m']);
    expect(first[4].state).toBe('review');
    const second = previewRatings(first[3], DEFAULT_STUDY_OPTIONS, new Date(first[3].due));
    expect([second[1].state, second[3].state]).toEqual(['learning', 'review']);
  });
  it('asks for more reviews when more should be remembered', () => {
    const days = (desiredRetention: number) =>
      previewRatings(reviewCard('r', 'a'), { ...DEFAULT_STUDY_OPTIONS, desiredRetention }, NOW)[3].scheduledDays;
    expect(days(0.95)).toBeLessThan(days(0.9));
    expect(days(0.9)).toBeGreaterThan(10);
  });
  it('tags or suspends cards that are forgotten too often', () => {
    const c = reviewCard('r', 'a', { lapses: 7 });
    expect(previewRatings(c, DEFAULT_STUDY_OPTIONS, NOW)[1]).toMatchObject({ lapses: 8, tags: [LEECH_TAG], suspended: false });
    expect(previewRatings(c, { ...DEFAULT_STUDY_OPTIONS, leechAction: 'suspend' }, NOW)[1].suspended).toBe(true);
    expect(previewRatings(c, DEFAULT_STUDY_OPTIONS, NOW)[3].tags).toEqual([]);
  });
  it('rejects steps it cannot read', () => {
    expect(parseSteps('1m 10m 1d')).toEqual(['1m', '10m', '1d']);
    expect(parseSteps('')).toEqual([]);
    expect(parseSteps('ten minutes')).toBe(null);
    expect(parseSteps('0m')).toBe(null);
  });
});

describe('search and answers', () => {
  it('combines words, fields and exclusions', () => {
    const { decks } = data([deck('Japanese'), deck('Kanji', 'Japanese')], []);
    const cards = [
      card('猫', 'Kanji', { back: 'cat', tags: ['animal'] }),
      card('犬', 'Japanese', { back: 'dog', tags: ['animal'], suspended: true }),
      reviewCard('水', 'Kanji', { back: 'water' }),
    ];
    const find = (q: string) => searchCards(cards, decks, q, NOW).map((c) => c.front);
    expect(find('')).toHaveLength(3);
    expect(find('tag:animal -is:suspended')).toEqual(['猫']);
    expect(find('deck:kanji is:due')).toEqual(['水']);
    expect(find('deck:"japanese › kanji" cat')).toEqual(['猫']);
  });
  it('accept equivalent typed answers', () => {
    expect(isRightAnswer('Modesty', ['humility; modesty'])).toBe(true);
    expect(isRightAnswer('eat', ['to eat'])).toBe(true);
    expect(isRightAnswer('けんそん', ['humility', 'けんそん'])).toBe(true);
    expect(isRightAnswer('thanks to', ['thanks to (someone/something)'])).toBe(true);
    expect(isRightAnswer('', ['x'])).toBe(false);
    expect(isRightAnswer('dog', ['cat'])).toBe(false);
  });
});

describe('statistics', () => {
  it('measure retention on scheduled reviews only', () => {
    const s = summarize([
      review('a', 'd', { rating: 1 }),
      review('b', 'd', { stateBefore: 'review' }),
      review('c', 'd', { stateBefore: 'review', rating: 1 }),
      review('e', 'd', { stateBefore: 'review', rating: 1, practice: true }),
    ]);
    expect(s).toMatchObject({ cards: 4, secondsPerCard: 6, retention: 0.5 });
    expect(summarize([]).retention).toBe(null);
  });
  it('show progress and upcoming reviews', () => {
    const cards = [card('n', 'a'), reviewCard('y', 'a'), reviewCard('m', 'a', { scheduledDays: 30, due: ago(-2) })];
    expect(deckProgress(cards)).toMatchObject({ total: 3, fresh: 1, young: 1, mature: 1, learned: 2 });
    expect(forecast(cards, TODAY, 4, 4).map((d) => d.count)).toEqual([1, 0, 1, 0]);
  });
});
