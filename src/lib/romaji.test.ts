import { describe, expect, it } from 'vitest';
import { looksRomanized, withoutRomaji } from './romaji';

describe('romaji', () => {
  it('finds a sentence that is Japanese in Latin letters', () => {
    expect(looksRomanized('Aisatsu no gozaimasu.')).toBe(true);
    expect(looksRomanized('Konnichiwa, watashi wa Yuki desu.')).toBe(true);
    expect(looksRomanized('Ohayō gozaimasu, sensei!')).toBe(true);
  });
  it('leaves English alone', () => {
    expect(looksRomanized('That means library.')).toBe(false);
    expect(looksRomanized('So now we know what to do.')).toBe(false);
    expect(looksRomanized('Good morning.')).toBe(false);
  });
  it('drops it from a line that is otherwise Japanese', () => {
    expect(withoutRomaji('Aisatsu no gozaimasu. どちら様ですか、と申されましたか。')).toBe('どちら様ですか、と申されましたか。');
    expect(withoutRomaji('Aisatsu no gozaimasu.')).toBe('Aisatsu no gozaimasu.');
    expect(withoutRomaji('ありがとう。 That means thank you.')).toBe('ありがとう。 That means thank you.');
  });
});
