import { describe, expect, it } from 'vitest';
import type { ReviewEntry, StudyCard } from '../../core/types/study';
import { conversationFindings, retentionEvidence, retentionFindings } from './findings';
import type { Observation } from './observations';
import type { Evidence } from './findings';
import { confidentlyDifferent, zScore } from './stats';

const NOW = new Date('2026-12-15T12:00:00');

function card(id: string, patch: Partial<StudyCard> = {}): StudyCard {
  return {
    id, deckId: 'd', characterId: null, front: id, reading: '', back: '', notes: '', mnemonic: '', tags: [],
    state: 'review', due: '', stability: 1, difficulty: 5, scheduledDays: 1, step: 0, reps: 3, lapses: 0,
    lastReview: null, suspended: false, buriedUntil: null, createdAt: '', updatedAt: '', ...patch,
  };
}

/** `count` reviews of `cardId`, `rememberedShare` of them remembered, spread over the last days at noon. */
function reviews(cardId: string, count: number, rememberedShare: number, hour = 12): ReviewEntry[] {
  return Array.from({ length: count }, (_, i) => {
    const at = new Date(NOW.getTime() - (i % 50) * 86_400_000);
    at.setHours(hour, 0, 0, 0);
    return {
      id: `${cardId}-${i}`, cardId, deckId: 'd', day: at.toISOString().slice(0, 10), reviewedAt: at.toISOString(),
      rating: i < Math.round(count * rememberedShare) ? 3 : 1, stateBefore: 'review', durationMs: 1000, practice: false,
    } as ReviewEntry;
  });
}

function evidence(cards: StudyCard[], all: ReviewEntry[]): Evidence {
  return { cards: Object.fromEntries(cards.map((c) => [c.id, c])), reviews: all, nameOf: (id) => ({ rin: 'Rin' })[id], now: NOW };
}

describe('stats', () => {
  it('needs enough evidence and a real difference', () => {
    expect(confidentlyDifferent({ hits: 54, total: 60 }, { hits: 36, total: 60 })).toBe(true);
    expect(confidentlyDifferent({ hits: 9, total: 10 }, { hits: 3, total: 10 }), 'too few').toBe(false);
    expect(confidentlyDifferent({ hits: 52, total: 60 }, { hits: 50, total: 60 }), 'too small').toBe(false);
    expect(zScore({ hits: 0, total: 0 }, { hits: 1, total: 2 })).toBe(0);
  });
});

describe('retentionFindings', () => {
  it('says what helps, with what it rests on', () => {
    const hooked = card('a', { mnemonic: 'a cat says neko' });
    const plain = card('b');
    const found = retentionFindings(evidence([hooked, plain], [...reviews('a', 60, 0.9), ...reviews('b', 60, 0.6)]));
    expect(found.map((f) => f.id)).toEqual(['mnemonic']);
    expect(found[0].text).toMatch(/memory hook better: 90% against 60%/);
    expect(found[0].evidence).toBe('60 and 60 reviews');
  });

  it('says nothing from little evidence, from noise, or from old reviews', () => {
    const cards = [card('a', { mnemonic: 'x' }), card('b')];
    expect(retentionFindings(evidence(cards, [...reviews('a', 12, 1), ...reviews('b', 12, 0)]))).toEqual([]);
    expect(retentionFindings(evidence(cards, [...reviews('a', 80, 0.8), ...reviews('b', 80, 0.78)]))).toEqual([]);
    const old = [...reviews('a', 60, 0.9), ...reviews('b', 60, 0.6)].map((r) => ({ ...r, reviewedAt: '2025-01-01T12:00:00.000Z' }));
    expect(retentionFindings(evidence(cards, old))).toEqual([]);
    expect(retentionEvidence(evidence(cards, old))).toEqual({ reviews: 0, enough: false });
  });

  it('ignores practice and learning steps, and compares teachers and times of day', () => {
    const rin = card('a', { characterId: 'rin' });
    const other = card('b', { characterId: 'nobody-known' });
    const practice = reviews('a', 100, 0).map((r) => ({ ...r, id: `p${r.id}`, practice: true }));
    const found = retentionFindings(evidence([rin, other], [...reviews('a', 60, 0.95, 9), ...reviews('b', 60, 0.6, 20), ...practice]));
    expect(found.map((f) => f.id).sort()).toEqual(['teacher:rin', 'time:in the evening', 'time:in the morning']);
    expect(found.find((f) => f.id === 'teacher:rin')?.text).toMatch(/what Rin teaches best/);
  });
});

describe('conversationFindings', () => {
  const seen = (kind: 'state' | 'answer', value: string, context: Partial<{ replyChars: number; replyWords: number; sessionMinutes: number }>, characterId = 'rin') => ({
    id: Math.random().toString(), at: NOW.toISOString(), subjectId: 's', characterId, kind, value,
    context: { replyChars: 100, replyWords: 0, sessionMinutes: 5, ...context },
  }) as Observation;
  const many = (count: number, make: (i: number) => Observation) => Array.from({ length: count }, (_, i) => make(i));

  it('finds that long turns confuse, only with enough of each', () => {
    const observations = [
      ...many(40, (i) => seen('state', i < 16 ? 'confused' : 'unclear', { replyChars: 600 }, i % 2 ? 'rin' : 'x')),
      ...many(40, (i) => seen('state', i < 2 ? 'confused' : 'unclear', { replyChars: 150 }, i % 2 ? 'rin' : 'x')),
    ];
    const found = conversationFindings(observations, (id) => ({ rin: 'Rin' })[id], NOW);
    expect(found.map((f) => f.id)).toEqual(['long-turns']);
    expect(found[0].text).toMatch(/after long explanations: 40% of the time against 5%/);
    expect(conversationFindings(observations.slice(0, 50), () => undefined, NOW)).toEqual([]);
  });

  it('finds that attention drops late in a conversation', () => {
    const observations = [
      ...many(35, (i) => seen('answer', i < 30 ? 'correct' : 'wrong', { sessionMinutes: 5 })),
      ...many(35, (i) => seen('answer', i < 15 ? 'correct' : 'partly', { sessionMinutes: 30 })),
    ];
    const found = conversationFindings(observations, () => undefined, NOW);
    expect(found.map((f) => f.id)).toEqual(['attention']);
    expect(found[0].text).toMatch(/less well after 20 minutes/);
  });
});
