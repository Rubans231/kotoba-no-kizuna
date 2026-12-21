import { describe, expect, it } from 'vitest';
import type { Assignment } from '../../core/types/lecture';
import { dayAfter, daysUntil, fallbackOutline, inOrder, parseAssignments, parseGrade, parseOutline, standing } from './parse';

describe('reading a lecture plan', () => {
  it('takes sections as objects or as plain names, and drops the empty ones', () => {
    const plan = parseOutline('```json\n{"title":"Light","opening":"Hello!","objectives":["See why"],"sections":[{"title":"Rays","points":["straight lines"]},"Lenses",{"title":""},{}]}\n```');
    expect(plan?.title).toBe('Light');
    expect(plan?.sections.map((s) => s.title)).toEqual(['Rays', 'Lenses']);
    expect(plan?.sections[0].points).toEqual(['straight lines']);
  });

  it('gives nothing for a reply that is not a plan', () => {
    expect(parseOutline('Sure! Here is a plan: first...')).toBeNull();
    expect(parseOutline('{"sections":[]}')).toBeNull();
  });

  it('caps the number of sections', () => {
    const many = JSON.stringify({ sections: Array.from({ length: 30 }, (_, i) => `Part ${i}`) });
    expect(parseOutline(many)?.sections).toHaveLength(10);
  });

  it('has a plan of its own when the model gives none', () => {
    const plan = fallbackOutline('Optics', [], 4);
    expect(plan.sections).toHaveLength(4);
    expect(plan.sections[0].title).toContain('Optics');
    expect(fallbackOutline('Optics', ['Rays', 'Lenses', 'Eyes'], 5).sections.map((s) => s.title)).toEqual(['Rays', 'Lenses', 'Eyes']);
  });
});

describe('reading homework and grades', () => {
  it('keeps the usable assignments, with a kind and a due time in range', () => {
    const got = parseAssignments('{"assignments":[{"title":"Explain","instructions":"Write 3 sentences.","kind":"essay","days":99},{"title":"","instructions":"x"},{"title":"No kind","instructions":"y","days":0}]}');
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ kind: 'essay', days: 14 });
    expect(got[1]).toMatchObject({ kind: 'short_answer', days: 3 });
    expect(parseAssignments('nonsense')).toEqual([]);
  });

  it('clamps a score and needs feedback', () => {
    expect(parseGrade('{"score": 140, "feedback": "Good.", "strengths": ["clear"], "fixes": []}')?.score).toBe(100);
    expect(parseGrade('{"score": -3, "feedback": "No."}')?.score).toBe(0);
    expect(parseGrade('{"score": 80}')).toBeNull();
    expect(parseGrade('Great job!')).toBeNull();
  });
});

const hw = (over: Partial<Assignment>): Assignment => ({
  id: 'a', subjectId: 's', lectureId: null, instanceId: 'i', characterId: 'c', title: 't', instructions: 'x', kind: 'essay', dueOn: '2026-12-25', status: 'open',
  answer: '', attempts: 0, score: null, feedback: '', createdAt: '2026-12-20T10:00:00Z', submittedAt: null, gradedAt: null, ...over,
});

describe('due dates', () => {
  it('counts days, across months', () => {
    expect(dayAfter('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysUntil('2026-12-25', '2026-12-21')).toBe(4);
    expect(daysUntil('2026-12-20', '2026-12-21')).toBe(-1);
  });

  it('is overdue only when open and late', () => {
    expect(standing(hw({}), '2026-12-26')).toBe('overdue');
    expect(standing(hw({}), '2026-12-25')).toBe('open');
    expect(standing(hw({ status: 'submitted' }), '2027-01-01')).toBe('submitted');
  });

  it('lists late work first, then the soonest due, then what is done', () => {
    const list = [hw({ id: 'done', status: 'graded', gradedAt: '2026-12-20T12:00:00Z' }), hw({ id: 'later', dueOn: '2026-12-30' }), hw({ id: 'late', dueOn: '2026-12-19' }), hw({ id: 'soon', dueOn: '2026-12-22' })];
    expect(inOrder(list, '2026-12-21').map((a) => a.id)).toEqual(['late', 'soon', 'later', 'done']);
  });
});
