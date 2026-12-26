import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const { allSlots, barLine, cleanScript, genericLine, reactionMoment, scriptOutdated, scriptPrompt, slotFor, tierOf, tierOfSlot } = await import('./barScript');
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
    expect(cleanScript({ 'start.sober.0': ' "Hi  there!" ', 'nope.sober.0': 'x', 'choose.tipsy.0': 7, 'youHit.drunk.0': 'x'.repeat(200) })).toEqual({ 'start.sober.0': { say: 'Hi there!' } });
    expect(cleanScript('nonsense')).toEqual({});
  });

  it('in a language subject, asks for her lines in the language at the level, with reading and meaning', () => {
    const prompt = scriptPrompt({ displayName: 'Mika', personality: 'Shy.', speechStyle: 'Soft.' }, { language: 'ja', level: 'N5' });
    expect(prompt).toContain('Everything she says is in Japanese');
    expect(prompt).toContain('level "N5"');
    expect(prompt).toContain('{"start.sober.0": {"say": "in Japanese", "reading": "...", "meaning": "in English"}');
    expect(prompt).not.toContain('plain everyday English');
  });

  it('keeps lines in the language with their reading and meaning, and none of a script that slipped into English', () => {
    const came = { say: '来たね！', reading: 'きたね！', meaning: 'You came!' };
    const ja = cleanScript({ 'start.sober.0': came, 'start.sober.1': { say: '来た！', reading: '来た！' }, 'peek.sober.0': 'こら！', 'choose.sober.0': { say: 'This one.', meaning: 'x' } }, 'ja');
    // The one in English is dropped (said in the generic words), and a reading with kanji isn't one.
    expect(ja).toEqual({ 'start.sober.0': came, 'start.sober.1': { say: '来た！' }, 'peek.sober.0': { say: 'こら！' } });
    const english = Object.fromEntries(allSlots().map((slot, i) => [slot, i < 3 ? { say: 'ひっく', meaning: 'hic' } : { say: 'Cheers!', meaning: 'Cheers!' }]));
    expect(cleanScript(english, 'ja')).toEqual({});
  });

  it('is written again in the language learned now; the generic lines are in Japanese for Japanese', () => {
    expect(scriptOutdated({ v: 2, language: '' }, '')).toBe(true);
    expect(scriptOutdated({ v: 3, language: '' }, 'ja')).toBe(true);
    expect(scriptOutdated({ v: 3, language: 'ja' }, 'ja')).toBe(false);
    expect(scriptOutdated(null, '')).toBe(true);
    for (const slot of allSlots()) {
      const line = genericLine(slot, 'ja')!;
      expect(line.language, slot).toBe('ja');
      expect(line.said.meaning, slot).toBeTruthy();
      if (/\p{Script=Han}/u.test(line.said.say)) expect(line.said.reading, slot).toMatch(/^[^\p{Script=Han}]+$/u);
    }
    expect(genericLine('start.sober.0', 'es')).toEqual({ said: { say: 'Oh, hey. Sit, sit. Pick one.' }, language: '' });
  });
});
