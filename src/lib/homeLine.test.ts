import { describe, expect, it } from 'vitest';
import type { StudyCard } from '../core/types/study';
import { cardToRecall, greetingWithRecall, studiedHardestFirst } from './homeLine';

const card = (front: string, extra: Partial<StudyCard> = {}): StudyCard =>
  ({ id: front, deckId: 'd', characterId: null, state: 'review', due: '', stability: 10, difficulty: 5, scheduledDays: 1, step: 0, reps: 3, lapses: 0, lastReview: '2026-12-01', suspended: false, buriedUntil: null, createdAt: '', updatedAt: '', front, reading: '', back: '', notes: '', mnemonic: '', tags: [], ...extra }) as StudyCard;

describe('home greeting', () => {
  it('only uses cards that were studied, hardest first', () => {
    const cards = [card('新'), card('猫', { state: 'new' }), card('犬', { lapses: 3 }), card('鳥', { stability: 2 }), card('停', { suspended: true })];
    expect(studiedHardestFirst(cards).map((c) => c.front)).toEqual(['犬', '鳥', '新']);
  });
  it('picks one of the hardest few, steadily', () => {
    const cards = Array.from({ length: 9 }, (_, i) => card(`語${i}`, { lapses: 9 - i }));
    expect(cardToRecall(cards, 0)?.front).toBe('語0');
    expect(cardToRecall(cards, 0.99)?.front).toBe('語4');
    expect(cardToRecall([card('x', { state: 'new' })], 0.5)).toBeNull();
  });
  it('adds the question, in Japanese only for a Japanese subject', () => {
    const words = { ja: (w: string) => `「${w}」、覚えてる？`, en: (w: string) => `Do you remember "${w}"?` };
    const g = { jp: 'おはよう。', en: 'Good morning.' };
    expect(greetingWithRecall(g, card('猫'), 'ja', words)).toEqual({ jp: 'おはよう。 「猫」、覚えてる？', en: 'Good morning. Do you remember "猫"?' });
    expect(greetingWithRecall(g, card('gato'), 'es', words).jp).toBe('おはよう。');
    expect(greetingWithRecall(g, null, 'ja', words)).toBe(g);
  });
});
