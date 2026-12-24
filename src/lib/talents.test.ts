import { describe, expect, it } from 'vitest';
import type { TalentState } from './talents';
import { DEFAULT_TALENTS, MAX_RANK, RANK_COST, awakened, cleanTalents, globalTalentId, nextRank, rankEffect, talentEffects, talentsOf, withResonance } from './talents';

const rin = { characterId: 'rin_slang', displayName: 'Rin', specialty: 'slang', archetype: 'big_sister' as const };
const mika = { characterId: 'gen_mika', displayName: 'Mika', specialty: 'Astronomy', archetype: 'professor' as const };

describe('talents', () => {
  it('are her own: the shipped ones by hand, generated ones as written, plain until then', () => {
    expect(talentsOf(rin, null).map((t) => t.name)).toEqual(['Register Radar', 'Ride or Die', 'Clout']);
    const plain = talentsOf(mika, null);
    expect(plain.map((t) => t.kind)).toEqual(['signature', 'heart', 'fortune']);
    expect(plain[0].teaching).toContain('Astronomy');
    const written = talentsOf(mika, [{ kind: 'signature', name: 'Star Chart', description: 'She maps ideas.', teaching: 'Draw a tiny star map for every idea.' }]);
    expect(written[0].name).toBe('Star Chart');
    expect(written[2].fortune).toBe('study');
  });

  it('are a long grind: resonance, a deeper bond, and gems at the top', () => {
    let state = DEFAULT_TALENTS;
    expect(nextRank(state, 'rin_slang', 'heart', 1, 0)?.missing).toBe('150 more resonance');
    state = withResonance(state, 'rin_slang', 150);
    expect(nextRank(state, 'rin_slang', 'heart', 1, 0)?.missing).toBeNull();
    state = awakened(state, 'rin_slang', 'heart');
    expect(state.resonance.rin_slang).toBe(0);
    expect(state.earned.rin_slang).toBe(150);
    state = withResonance(state, 'rin_slang', 400);
    expect(nextRank(state, 'rin_slang', 'heart', 1, 0)?.missing).toBe('a bond of level 2 (now 1)');
    // Rank 4 and 5 cost gems too.
    const top = { ...state, ranks: { rin_slang: { heart: 3 } }, resonance: { rin_slang: 5000 } };
    expect(nextRank(top, 'rin_slang', 'heart', 6, 100)?.missing).toBe('200 more gems');
    expect(RANK_COST.reduce((a, b) => a + b, 0) * 3).toBeGreaterThan(20000);
    expect(nextRank({ ...state, ranks: { rin_slang: { heart: MAX_RANK } } }, 'rin_slang', 'heart', 6, 9999)).toBeNull();
  });

  it('do what they say, and a full signature is taken on by everyone', () => {
    const talents = talentsOf(rin, null);
    const aoi = { characterId: 'aoi_grammar', talents: talentsOf({ ...rin, characterId: 'aoi_grammar' }, null) };
    let state: TalentState = { ...DEFAULT_TALENTS, ranks: { rin_slang: { signature: 2, heart: 3, fortune: 2 } } };
    let own = talentEffects(state, 'rin_slang', talents, [{ characterId: 'rin_slang', talents }, aoi], []);
    expect(own.teaching[0]).toMatch(/^Often: say for each new word/);
    expect(own.bondXp).toBe(0.25);
    expect(own.storyBonus).toBe(0.3);
    expect(own.sellBonus).toBe(0);
    // Aoi, at rank 5 of Rin's signature, with its switch on, has Rin's effect.
    state = { ...state, ranks: { rin_slang: { signature: 5 } } };
    const forAoi = (enabled: string[]) => talentEffects(state, 'aoi_grammar', aoi.talents, [{ characterId: 'rin_slang', talents }, aoi], enabled);
    expect(forAoi([globalTalentId('rin_slang')]).globalEffects).toEqual(['register_radar']);
    expect(forAoi([]).globalEffects).toEqual([]);
    expect(rankEffect(talents[0], 5)).toMatch(/^Every companion, always/);
  });

  it('doubles what she earns once her heart is full', () => {
    const state = { ...DEFAULT_TALENTS, ranks: { rin_slang: { heart: 5 } } };
    expect(withResonance(state, 'rin_slang', 3).resonance.rin_slang).toBe(6);
  });

  it('reads what the model wrote, or nothing', () => {
    expect(cleanTalents({ signature: { name: 'Star Chart', description: 'Maps.', teaching: 'Draw a star map.' }, heart: { name: 'Orbit', description: 'Slowly closer.' }, fortune: { name: '' } })?.map((t) => t.kind)).toEqual(['signature', 'heart']);
    expect(cleanTalents({ signature: { name: 'No teaching', description: 'x' } })).toBeNull();
    expect(cleanTalents('nope')).toBeNull();
  });
});
