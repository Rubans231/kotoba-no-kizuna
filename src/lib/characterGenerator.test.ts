import { describe, expect, it } from 'vitest';
import { buildCharacterGenPrompt } from './characterGenerator';

describe('the instructions to invent a companion', () => {
  it('say who it is, and never "she" of a man', () => {
    expect(buildCharacterGenPrompt(4, [], 'female')).toContain('a young woman (an adult)');
    const his = buildCharacterGenPrompt(5, ['keigo'], 'male', { name: 'Snow', tagline: 'cold', outfit: 'coats', scene: 'snow' });
    expect(his).toContain('a young man (an adult)');
    expect(his).toContain('Avoid specialties too close');
    expect(his.replace(/"she"/g, '')).not.toMatch(/\b(she|her|hers)\b/i);
  });
});
