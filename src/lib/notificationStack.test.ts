import { describe, expect, it } from 'vitest';
import { anchorTo, clampStack, defaultBellPos } from './notificationStack';

describe('clampStack', () => {
  const view = { width: 1000, height: 700 };
  const card = { width: 340, height: 120 };

  it('leaves a place inside the window as it is', () => {
    expect(clampStack({ x: 100, y: 200 }, card, view)).toEqual({ x: 100, y: 200 });
  });

  it('keeps all of it in the window', () => {
    expect(clampStack({ x: 900, y: 690 }, card, view)).toEqual({ x: 660, y: 580 });
    expect(clampStack({ x: -20, y: -5 }, card, view)).toEqual({ x: 0, y: 0 });
  });

  it('follows the window when it gets smaller', () => {
    expect(clampStack({ x: 660, y: 580 }, card, { width: 800, height: 500 })).toEqual({ x: 460, y: 380 });
  });

  it('keeps the top left corner in a window smaller than it', () => {
    expect(clampStack({ x: 50, y: 10 }, card, { width: 300, height: 100 })).toEqual({ x: 0, y: 0 });
  });

  it('rounds to whole pixels', () => {
    expect(clampStack({ x: 10.6, y: 20.2 }, card, view)).toEqual({ x: 11, y: 20 });
  });
});

describe('defaultBellPos', () => {
  it('is top right', () => {
    expect(defaultBellPos({ width: 44, height: 44 }, { width: 1000, height: 700 })).toEqual({ x: 940, y: 16 });
  });
});

describe('anchorTo', () => {
  const view = { width: 1000, height: 700 };
  const size = { width: 44, height: 44 };

  it('hangs under a bell top right, right edges together', () => {
    const a = anchorTo({ x: 940, y: 16, ...size }, view);
    expect(a.style).toEqual({ top: 68, right: 16 });
    expect(a).toMatchObject({ below: true, alignRight: true, maxHeight: 624, maxWidth: 976 });
  });

  it('stands over a bell bottom left, left edges together', () => {
    const a = anchorTo({ x: 20, y: 640, ...size }, view);
    expect(a.style).toEqual({ bottom: 68, left: 20 });
    expect(a).toMatchObject({ below: false, alignRight: false, maxHeight: 624, maxWidth: 972 });
  });

  it('never starts outside the window', () => {
    expect(anchorTo({ x: 0, y: 0, ...size }, view).style).toEqual({ top: 52, left: 8 });
    expect(anchorTo({ x: 980, y: 0, width: 44, height: 44 }, view).style.right).toBe(8);
  });
});
