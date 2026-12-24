import { describe, expect, it } from 'vitest';
import { GRUDGE_HOURS, enforceConduct, grudgeBlock, nextGrudge } from './conduct';
import type { CompanionReply } from '../core/types/companion';

const reply = (tone: CompanionReply['player_tone'], expression: CompanionReply['expression']): CompanionReply => ({
  player_tone: tone,
  speech: 'Ah, a rather spirited greeting! Bonjour to you as well.',
  delivery: '',
  expression,
  translation: '',
  vocab_introduced: [{ word: 'bonjour', reading: '', meaning: 'hello', nuance: '', mnemonic: '', related_words: [] }],
  relationship_delta: { affection: 1, trust: 0, respect: 0, comfort: 0, friendship: 0, study_compatibility: 0, shared_memories: 0 },
  player_state: 'unclear',
  answer_check: 'none',
});

describe('being treated badly', () => {
  it('never smiles at an insult, and it costs', () => {
    const fixed = enforceConduct(reply('rude', 'happy'));
    expect(fixed.expression).toBe('annoyed');
    expect(fixed.relationship_delta.affection).toBeLessThan(0);
    expect(fixed.relationship_delta.respect).toBeLessThan(0);
    expect(fixed.vocab_introduced).toEqual([]);
    expect(enforceConduct(reply('lewd', 'sad')).expression).toBe('sad');
  });

  it('leaves a kind or playful message alone', () => {
    expect(enforceConduct(reply('playful', 'happy'))).toEqual(reply('playful', 'happy'));
    expect(enforceConduct(reply(undefined, 'happy')).expression).toBe('happy');
  });

  it('holds a grudge that grows, ends with an apology, and fades with time', () => {
    const t0 = new Date('2026-12-24T10:00:00Z');
    const once = nextGrudge(null, 'rude', t0)!;
    expect(once.times).toBe(1);
    const twice = nextGrudge(once, 'hostile', new Date('2026-12-24T10:05:00Z'))!;
    expect(twice).toMatchObject({ times: 2, worst: 'hostile' });
    expect(nextGrudge(twice, 'rude', new Date('2026-12-24T10:06:00Z'))!.worst).toBe('hostile');
    expect(nextGrudge(twice, 'neutral', new Date('2026-12-24T11:00:00Z'))).toBe(twice);
    expect(nextGrudge(twice, 'apologetic', new Date('2026-12-24T11:00:00Z'))).toBeNull();
    const later = new Date(t0.getTime() + (GRUDGE_HOURS + 1) * 3_600_000);
    expect(nextGrudge(once, 'neutral', later)).toBeNull();
    expect(grudgeBlock(once, later)).toBe('');
    expect(grudgeBlock(once, new Date('2026-12-24T12:00:00Z'))).toContain('rude to you 2 hours ago');
  });
});
