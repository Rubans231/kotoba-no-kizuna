import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({}));
const { immersionRule, reviewAnswer } = await import('./headmaster');

describe('the headmaster is reminded', () => {
  const plan = 'Name: Optics\nGoal: lenses\nTopics:\n1. Light\n2. Mirrors\n3. Lenses';
  it('when he writes a plan instead of proposing it', () => {
    expect(reviewAnswer(plan, [])).toContain('propose_subject');
    expect(reviewAnswer(plan, ['propose_subject'])).toBe(null);
    expect(reviewAnswer('Why do you want to learn it?\n1. A hobby\n2. A course\n3. Curiosity', [])).toBe(null);
  });
  it('when he claims a search he did not do', () => {
    expect(reviewAnswer('The search shows that you know no greetings.', [])).toContain('did not look');
    expect(reviewAnswer('I looked through your cards.', ['search_learned'])).toBe(null);
    expect(reviewAnswer('You learned こんにちは in July.', [])).toBe(null);
  });
});

describe('the headmaster, while the learner studies a language', () => {
  it('speaks it at their level, with the English after the marker', () => {
    const rule = immersionRule({ language: 'ja', level: 'N5' });
    expect(rule).toContain('speak to them in Japanese');
    expect(rule).toContain('level "N5"');
    expect(rule).toContain('=== ENGLISH ===');
    expect(immersionRule({ language: '', level: '' })).toBe('');
    expect(immersionRule(undefined)).toBe('');
  });
  it('is reminded when he slipped into English', () => {
    expect(reviewAnswer('Let us plan your week.', [], 'ja')).toContain('Say it again in Japanese');
    expect(reviewAnswer('今週の計画を立てましょう。\n=== ENGLISH ===\nLet us plan your week.', [], 'ja')).toBe(null);
    expect(reviewAnswer('Let us plan your week.', [], '')).toBe(null);
  });
});
