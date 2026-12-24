import { describe, expect, it } from 'vitest';
import type { ScheduleSlot, Subject } from '../core/types/subject';
import { currentSubject, describeSlot, scheduledSubject } from './schedule';

const subject = (id: string, ...schedule: ScheduleSlot[]): Subject => ({
  id, name: id, description: '', level: '', topics: [], language: '', deckId: id, schedule, createdAt: '',
});
const slot = (days: number[], start: string, end: string): ScheduleSlot => ({ days, start, end });
/** 15 June 2026 is a Monday. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, 15 + day, hour, minute);
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

describe('schedule', () => {
  const japanese = subject('ja', slot(EVERY_DAY, '08:00', '09:00'));
  const optics = subject('optics', slot([0, 2], '18:00', '20:00'));
  const night = subject('night', slot([6], '22:00', '01:00'));
  const all = [japanese, optics, night];

  it('finds the subject whose time it is', () => {
    expect(scheduledSubject(all, at(0, 8))).toBe('ja');
    expect(scheduledSubject(all, at(0, 9))).toBe(null);
    expect(scheduledSubject(all, at(0, 19, 59))).toBe('optics');
    expect(scheduledSubject(all, at(1, 19))).toBe(null);
  });
  it('runs past midnight', () => {
    expect(scheduledSubject(all, at(6, 23))).toBe('night');
    expect(scheduledSubject(all, at(7, 0, 30))).toBe('night');
    expect(scheduledSubject(all, at(7, 1))).toBe(null);
    expect(scheduledSubject(all, at(1, 0, 30))).toBe(null);
  });
  it('prefers the one that started later', () => {
    expect(scheduledSubject([subject('long', slot(EVERY_DAY, '06:00', '23:00')), japanese], at(0, 8, 30))).toBe('ja');
  });
  it('keeps a choice until the schedule changes', () => {
    const choice = { subjectId: 'optics', at: at(0, 8, 10).toISOString() };
    expect(currentSubject(all, choice, at(0, 8, 50))).toBe('optics');
    expect(currentSubject(all, choice, at(0, 12))).toBe('optics');
    expect(currentSubject(all, choice, at(1, 8, 5))).toBe('ja');
    expect(currentSubject(all, { ...choice, at: at(0, 7).toISOString() }, at(0, 8, 5))).toBe('ja');
  });
  it('copes with no choice, no slots and deleted subjects', () => {
    expect(currentSubject(all, null, at(0, 12))).toBe('ja');
    expect(currentSubject([optics], { subjectId: 'gone', at: at(0, 1).toISOString() }, at(0, 12))).toBe('optics');
    expect(currentSubject([], null, at(0, 12))).toBe(null);
  });
  it('is described briefly', () => {
    expect(describeSlot(slot([0, 1, 2, 3, 4], '18:00', '19:00'))).toBe('Mon-Fri 18:00-19:00');
    expect(describeSlot(slot([5, 0], '18:00', '19:00'))).toBe('Mon, Sat 18:00-19:00');
    expect(describeSlot(slot(EVERY_DAY, '18:00', '19:00'))).toBe('Every day 18:00-19:00');
  });
});
