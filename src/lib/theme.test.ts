import { describe, expect, it } from 'vitest';
import { THEMES, darken, inkFor, themeById, themeVars } from './theme';

const base = { theme: 'dark', accent: '', background: '', rounding: 'normal' as const };

describe('themeVars', () => {
  it('leaves the colours of the app alone by default', () => {
    expect(Object.keys(themeVars(base)).sort()).toEqual(['--radius', '--radius-small']);
  });
  it('derives the text and shade of an accent of the player', () => {
    const v = themeVars({ ...base, accent: '#ffd166' });
    expect(v['--accent']).toBe('#ffd166');
    expect(v['--accent-ink']).toBe('#101418');
    expect(themeVars({ ...base, accent: '#1a3a8a' })['--accent-ink']).toBe('#ffffff');
  });
  it('ignores a colour that is not one', () => {
    expect(themeVars({ ...base, accent: 'red', background: '#12' })['--accent']).toBeUndefined();
  });
  it('takes the own background over the theme', () => {
    expect(themeVars({ ...base, theme: 'warm', background: '#101010' })['--bg']).toBe('#101010');
  });
  it('rounds', () => {
    expect(themeVars({ ...base, rounding: 'sharp' })['--radius']).toBe('4px');
  });
});

describe('themes', () => {
  it('falls back to the first, and every one is complete', () => {
    expect(themeById('nope').id).toBe('dark');
    for (const t of THEMES.filter((t) => t.light)) expect(t.vars['--text']).toBeTruthy();
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  });
  it('darkens', () => {
    expect(darken('#ffffff', 0.5)).toBe('#808080');
    expect(inkFor('#ffffff')).toBe('#101418');
  });
});
