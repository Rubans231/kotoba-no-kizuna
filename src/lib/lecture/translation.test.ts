import { describe, expect, it } from 'vitest';
import { ENGLISH_MARKER, mainText, splitTranslation } from './translation';

describe('splitTranslation', () => {
  it('splits at the marker', () => {
    expect(splitTranslation(`こんにちは (こんにちは)\n\n${ENGLISH_MARKER}\nHello.`)).toEqual({ main: 'こんにちは (こんにちは)', english: 'Hello.' });
  });
  it('accepts small variations', () => {
    expect(splitTranslation('はい\n=== English translation ===\nYes').english).toBe('Yes');
    expect(splitTranslation('はい\n**=== ENGLISH ===**\nYes').english).toBe('Yes');
  });
  it('leaves text without a marker whole', () => {
    expect(splitTranslation('Plain.')).toEqual({ main: 'Plain.', english: '' });
    expect(mainText('Plain.')).toBe('Plain.');
  });
});
