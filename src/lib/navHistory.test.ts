import { describe, expect, it } from 'vitest';
import { History } from './navHistory';

const make = (limit?: number) => new History<string>((a, b) => a === b, limit);

describe('History', () => {
  it('goes back and forward', () => {
    const h = make();
    ['home', 'shop', 'profile'].forEach((p) => h.push(p));
    expect(h.back()).toBe('shop');
    expect(h.back()).toBe('home');
    expect(h.back()).toBeNull();
    expect(h.forward()).toBe('shop');
    expect(h.canGoForward).toBe(true);
  });
  it('drops what was forward when going somewhere new', () => {
    const h = make();
    ['a', 'b', 'c'].forEach((p) => h.push(p));
    h.back();
    h.back();
    h.push('d');
    expect(h.canGoForward).toBe(false);
    expect(h.back()).toBe('a');
  });
  it('counts the same place twice once', () => {
    const h = make();
    ['a', 'a', 'a'].forEach((p) => h.push(p));
    expect(h.canGoBack).toBe(false);
  });
  it('keeps only the last places', () => {
    const h = make(3);
    ['a', 'b', 'c', 'd', 'e'].forEach((p) => h.push(p));
    expect(h.back()).toBe('d');
    expect(h.back()).toBe('c');
    expect(h.back()).toBeNull();
  });
});
