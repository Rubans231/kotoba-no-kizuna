import { describe, expect, it } from 'vitest';
import { Matcher, describeBinding, findConflict, stepsOf, worksWhileTyping, isPlain } from './combo';
import { stepFromEvent } from './combo';

const press = (key: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; code: string }> = {}) =>
  stepFromEvent({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe('stepFromEvent', () => {
  it('writes modifiers in a fixed order', () => {
    expect(press('B', { ctrlKey: true, shiftKey: true, code: 'KeyB' })).toBe('Ctrl+Shift+b');
    expect(press('k', { ctrlKey: true })).toBe('Ctrl+k');
    expect(press(',', { ctrlKey: true })).toBe('Ctrl+,');
  });
  it('goes by the key, not the sign, with Alt', () => {
    expect(press('¡', { altKey: true, code: 'Digit1' })).toBe('Alt+1');
  });
  it('lets a shifted character say so itself', () => {
    expect(press('G', { shiftKey: true })).toBe('G');
    expect(press('?', { shiftKey: true })).toBe('?');
    expect(press('Tab', { shiftKey: true })).toBe('Shift+Tab');
  });
  it('ignores modifiers alone and names space', () => {
    expect(press('Shift', { shiftKey: true })).toBeNull();
    expect(press(' ')).toBe('Space');
  });
});

describe('classes of step', () => {
  it('knows which work while typing', () => {
    expect(worksWhileTyping('Ctrl+b')).toBe(true);
    expect(worksWhileTyping('Alt+1')).toBe(true);
    expect(worksWhileTyping('Escape')).toBe(true);
    expect(worksWhileTyping('g')).toBe(false);
    expect(isPlain('g')).toBe(true);
    expect(isPlain('Ctrl+g')).toBe(false);
    expect(isPlain('Shift+Tab')).toBe(true);
  });
  it('shows', () => {
    expect(describeBinding('Ctrl+b')).toBe('Ctrl+B');
    expect(describeBinding('g h')).toBe('g then h');
    expect(stepsOf(' g   h ')).toEqual(['g', 'h']);
  });
});

describe('findConflict', () => {
  const bindings = { home: ['g h'], gacha: ['g w'], bottom: ['G'], sidebar: ['Ctrl+b'] };
  it('finds the same binding and prefixes', () => {
    expect(findConflict(bindings, 'g h', 'x')).toBe('home');
    expect(findConflict(bindings, 'g', 'x')).toBe('home');
    expect(findConflict(bindings, 'g h x', 'x')).toBe('home');
  });
  it('allows what is free, and an action its own binding', () => {
    expect(findConflict(bindings, 'g z', 'x')).toBeNull();
    expect(findConflict(bindings, 'g h', 'home')).toBeNull();
    expect(findConflict(bindings, 'Ctrl+k', 'x')).toBeNull();
  });
});

describe('Matcher', () => {
  const bindings = { home: ['g h'], top: ['g g'], one: ['x'], long: ['x y'], bottom: ['G'] };
  it('runs a one-step binding at once', () => {
    const m = new Matcher(() => ({ bottom: ['G'] }));
    expect(m.feed('G')).toEqual({ run: 'bottom', pending: false, consumed: true });
  });
  it('waits for the second step of a chord', () => {
    const m = new Matcher(() => bindings);
    expect(m.feed('g')).toEqual({ pending: true, consumed: true });
    expect(m.feed('h')).toEqual({ run: 'home', pending: false, consumed: true });
    expect(m.active).toBe(false);
  });
  it('starts over when the step does not continue', () => {
    const m = new Matcher(() => bindings);
    m.feed('g');
    expect(m.feed('G')).toEqual({ run: 'bottom', pending: false, consumed: true });
    m.feed('g');
    expect(m.feed('q')).toEqual({ pending: false, consumed: false });
  });
  it('runs the short one after a pause if a longer one shares it', () => {
    const m = new Matcher(() => bindings);
    expect(m.feed('x')).toEqual({ pending: true, consumed: true });
    expect(m.timeout()).toBe('one');
    m.feed('x');
    expect(m.feed('y')).toEqual({ run: 'long', pending: false, consumed: true });
  });
  it('lets keys that are bound to nothing through', () => {
    const m = new Matcher(() => bindings);
    expect(m.feed('q')).toEqual({ pending: false, consumed: false });
  });
});
