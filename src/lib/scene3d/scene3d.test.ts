import { describe, expect, it } from 'vitest';
import { arc, damp, easeInOutCubic, easeOutBack, easeOutElastic, phase, rng, shake } from './easing';
import { FrameBudget, PROFILES, pickQuality, pixelRatio } from './quality';

describe('3D quality', () => {
  it('falls back to 2D when asked, when motion is reduced, or without WebGL', () => {
    expect(pickQuality('off', false, true, 'NVIDIA GeForce RTX 4070 Ti')).toBeNull();
    expect(pickQuality('high', true, true, 'NVIDIA GeForce RTX 4070 Ti')).toBeNull();
    expect(pickQuality('auto', false, false, null)).toBeNull();
  });

  it('picks the tier from the GPU on auto', () => {
    expect(pickQuality('auto', false, true, 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti)')?.tier).toBe('high');
    expect(pickQuality('auto', false, true, 'AMD Radeon RX 6700 XT')?.tier).toBe('high');
    expect(pickQuality('auto', false, true, 'Mesa Intel(R) UHD Graphics 620')?.tier).toBe('low');
    expect(pickQuality('auto', false, true, 'llvmpipe (LLVM 20.1.2, 256 bits)')?.tier).toBe('low');
    expect(pickQuality('auto', false, true, null)?.tier).toBe('high');
  });

  it('obeys a forced tier', () => {
    expect(pickQuality('low', false, true, 'NVIDIA GeForce RTX 4090')).toBe(PROFILES.low);
    expect(pickQuality('high', false, true, 'llvmpipe')).toBe(PROFILES.high);
  });

  it('keeps the low tier light', () => {
    expect(PROFILES.low.bloom).toBe(false);
    expect(PROFILES.low.shadows).toBe(false);
    expect(PROFILES.low.maxDpr).toBeLessThanOrEqual(1);
    expect(PROFILES.high.shadows).toBeLessThanOrEqual(1024);
  });

  it('draws big windows under the pixel budget', () => {
    expect(pixelRatio(PROFILES.high, 1280, 720, 1)).toBe(1);
    expect(pixelRatio(PROFILES.high, 1280, 720, 2)).toBe(1.5);
    const r = pixelRatio(PROFILES.high, 3840, 2160, 1);
    expect(3840 * r * 2160 * r).toBeLessThanOrEqual(PROFILES.high.maxPixels + 1);
    expect(pixelRatio(PROFILES.low, 1920, 1080, 2)).toBeLessThan(1);
  });

  it('steps down once when frames are slow, never on a single hitch', () => {
    const budget = new FrameBudget(26, 10);
    for (let i = 0; i < 9; i++) expect(budget.add(i === 4 ? 200 : 16)).toBe(false);
    for (let i = 0; i < 20; i++) expect(budget.add(16)).toBe(false);
    const slow = new FrameBudget(26, 10);
    const drops = Array.from({ length: 30 }, () => slow.add(40)).filter(Boolean);
    expect(drops).toHaveLength(1);
  });
});

describe('3D easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const f of [easeInOutCubic, easeOutBack, easeOutElastic]) {
      expect(f(0)).toBeCloseTo(0, 5);
      expect(f(1)).toBeCloseTo(1, 5);
    }
  });

  it('overshoots when popping in', () => {
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => easeOutBack(i / 49)))).toBeGreaterThan(1.05);
  });

  it('hops and comes back down', () => {
    expect(arc(0)).toBe(0);
    expect(arc(0.5)).toBe(1);
    expect(arc(1)).toBe(0);
  });

  it('measures a phase inside a window', () => {
    expect(phase(0.5, 1, 2)).toBe(0);
    expect(phase(1.5, 1, 2)).toBe(0.5);
    expect(phase(3, 1, 2)).toBe(1);
  });

  it('smooths the same at any frame rate', () => {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 60; i++) a += (1 - a) * damp(0.25, 1 / 60);
    for (let i = 0; i < 144; i++) b += (1 - b) * damp(0.25, 1 / 144);
    expect(a).toBeCloseTo(b, 3);
  });

  it('repeats the same random numbers for the same seed', () => {
    const a = rng(7);
    const b = rng(7);
    const xs = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it('shakes and then rests', () => {
    expect(shake(-0.1, 1, 1)).toEqual({ x: 0, y: 0 });
    expect(shake(2, 1, 1)).toEqual({ x: 0, y: 0 });
    expect(Math.abs(shake(0.999, 1, 1).x)).toBeLessThan(0.001);
  });
});

describe('the GPU WebKit hides', () => {
  it('is unknown on Linux, so High, and still Apple on a Mac', async () => {
    const { knownGpu, pickQuality: pick } = await import('./quality');
    expect(knownGpu('Apple GPU', 'Linux x86_64')).toBeNull();
    expect(pick('auto', false, true, knownGpu('Apple GPU', 'Linux x86_64'))?.tier).toBe('high');
    expect(pick('auto', false, true, knownGpu('Apple GPU', 'MacIntel'))?.tier).toBe('low');
    expect(pick('auto', false, true, knownGpu('llvmpipe (LLVM 20)', 'Linux x86_64'))?.tier).toBe('low');
  });
});
