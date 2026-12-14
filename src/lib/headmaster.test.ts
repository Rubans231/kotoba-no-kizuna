import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({}));
const { reviewAnswer } = await import('./headmaster');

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
