import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const { allSlots, barLine, cleanScript, reactionMoment, scriptPrompt, slotFor, tierOf, tierOfSlot } = await import('./barScript');
import type { BarEvent } from './barGame';

const drink = (who: 'you' | 'her', strong: boolean): BarEvent => ({ kind: 'drink', who, dose: strong ? 30 : 5, strong });

describe('her lines at the bar', () => {
  it('has a line for every moment at every level she can be at, generic until she has her own', () => {
    const slots = allSlots();
    expect(new Set(slots).size).toBe(slots.length);
    expect(slots.length).toBeGreaterThan(30);
    for (const slot of slots) expect(barLine(null, slot).text, slot).not.toBe('');
  });

  it('gets happier and wilder the drunker she is', () => {
    expect([tierOf(0), tierOf(34), tierOf(35), tierOf(69), tierOf(70), tierOf(100)]).toEqual(['sober', 'sober', 'tipsy', 'tipsy', 'drunk', 'drunk']);
    const herHit = [drink('you', false), drink('her', true)];
    expect(reactionMoment(herHit, 'sober')).toEqual({ moment: 'herHit', mood: 'annoyed' });
    expect(reactionMoment(herHit, 'drunk')).toEqual({ moment: 'herHit', mood: 'happy' });
    const nothing = [drink('you', false), drink('her', false)];
    expect(reactionMoment(nothing, 'sober').mood).toBe('neutral');
    expect(reactionMoment(nothing, 'tipsy').mood).toBe('happy');
    expect(reactionMoment([...herHit, { kind: 'out', who: 'her' }], 'drunk').moment).toBe('herOut');
  });

  it('says a moment at her level, or the nearest level it is written for', () => {
    expect(slotFor('herHit', 'tipsy', () => 0)).toBe('herHit.tipsy.0');
    expect(slotFor('herHit', 'drunk', () => 0.99)).toBe('herHit.drunk.1');
    expect(slotFor('swap', 'drunk', () => 0)).toBe('swap.sober.0');
    expect(slotFor('lastOrders', 'sober', () => 0)).toBe('lastOrders.drunk.0');
    expect(tierOfSlot('choose.drunk.1')).toBe('drunk');
  });

  it('asks for every line, and keeps only good ones', () => {
    const prompt = scriptPrompt({ displayName: 'Mika', personality: 'Shy.', speechStyle: 'Soft.' });
    for (const slot of allSlots()) expect(prompt).toContain(`"${slot}"`);
    expect(cleanScript({ 'start.sober.0': ' "Hi  there!" ', 'nope.sober.0': 'x', 'choose.tipsy.0': 7, 'youHit.drunk.0': 'x'.repeat(200) })).toEqual({ 'start.sober.0': 'Hi there!' });
    expect(cleanScript('nonsense')).toEqual({});
  });
});
