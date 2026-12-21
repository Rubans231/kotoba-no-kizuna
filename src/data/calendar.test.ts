import { describe, expect, it } from 'vitest';
import { calendarFrom, daysLeft, eventOn, EVENTS, nextEvent } from './calendar';

const on = (month: number, day: number, year = 2026) => new Date(year, month - 1, day);

describe('the seasonal calendar', () => {
  it('has an event for every day of the year, from its start to the next one', () => {
    for (let month = 1; month <= 12; month++) for (let day = 1; day <= 28; day++) expect(eventOn(on(month, day))).toBeTruthy();
    expect(eventOn(on(3, 1)).id).toBe('cherry-blossom');
    expect(eventOn(on(4, 15)).id).toBe('cherry-blossom');
    expect(eventOn(on(4, 16)).id).toBe('golden-week');
    expect(eventOn(on(7, 7)).id).toBe('tanabata');
    expect(eventOn(on(8, 15)).id).toBe('summer-matsuri');
    expect(eventOn(on(10, 31)).id).toBe('midnight-masquerade');
  });

  it('carries the new year across the end of the year', () => {
    expect(eventOn(on(12, 25)).id).toBe('new-year');
    expect(eventOn(on(12, 31)).id).toBe('new-year');
    expect(eventOn(on(1, 1)).id).toBe('new-year');
    expect(eventOn(on(1, 14)).id).toBe('new-year');
    expect(eventOn(on(1, 15)).id).toBe('snow-country');
  });

  it('counts the days until the next event', () => {
    expect(daysLeft(on(2, 28))).toBe(1);
    expect(daysLeft(on(3, 1))).toBe(46);
    expect(daysLeft(on(12, 31))).toBe(15);
    expect(nextEvent(eventOn(on(12, 26))).id).toBe('snow-country');
  });

  it('lists the year starting with the one on', () => {
    const list = calendarFrom(on(9, 20));
    expect(list[0].id).toBe('harvest-moon');
    expect(list).toHaveLength(EVENTS.length);
  });

  it('gives every event what the banner needs', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
    for (const event of EVENTS) {
      expect(event.scene && event.outfit && event.gift.name).toBeTruthy();
      expect(event.colors).toHaveLength(2);
    }
  });
});
