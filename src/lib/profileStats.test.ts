import { describe, expect, it } from 'vitest';
import { PROFILE_STATS, hours, statById } from './profileStats';
import type { StatInput } from './profileStats';

const input: StatInput = {
  profile: { id: 'u', username: 'Robin', accountLevel: 7, experiencePoints: 1234, unlockedAbilities: ['a', 'b'], enabledAbilities: [], gems: 10, shards: 3, pityCounter: 0, createdAt: '2026-01-15T10:00:00Z' },
  cards: [],
  reviews: [],
  companions: [],
  conversations: [[{ sender: 'player' }, { sender: 'companion' }, { sender: 'player' }] as never],
  today: '2026-12-20',
  restDay: false,
};

describe('profile stats', () => {
  it('has unique ids, and every one can be computed from nothing', () => {
    expect(new Set(PROFILE_STATS.map((s) => s.id)).size).toBe(PROFILE_STATS.length);
    for (const stat of PROFILE_STATS) expect(typeof stat.value(input)).toBe('string');
  });
  it('says what it measures', () => {
    expect(statById('level')!.value(input)).toBe('7');
    expect(statById('xp')!.value(input)).toBe('1,234 XP');
    expect(statById('messages')!.value(input)).toBe('2');
    expect(statById('streak')!.value(input)).toBe('0 days');
    expect(statById('retention')!.value(input)).toBe('–');
    expect(statById('topBond')!.value(input)).toBe('–');
    expect(statById('abilities')!.value({ ...input, talentRanks: 2 })).toBe('2');
  });
  it('writes time', () => {
    expect(hours(42)).toBe('42 min');
    expect(hours(90)).toBe('1.5 h');
    expect(hours(1200)).toBe('20 h');
  });
});
