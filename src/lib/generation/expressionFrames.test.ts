import { describe, expect, it } from 'vitest';
import { HEADMASTER_SPRITE, drawnFrames, frameKey, framesOf, keysToRedraw, withoutFaceTags } from './expressionFrames';

describe('withoutFaceTags', () => {
  it('keeps who she is and drops what her face does', () => {
    const rin = 'short hair, orange hair, messy hair, hair streak, grin, one eye closed, oversized hoodie, smiling';
    expect(withoutFaceTags(rin)).toBe('short hair, orange hair, messy hair, hair streak, oversized hoodie');
    expect(withoutFaceTags('long hair, gentle expression, holding book')).toBe('long hair, holding book');
  });
});

describe('redrawing frames', () => {
  const assets = {
    [frameKey('rin', 'neutral', 'closed')]: '/data/sprite.png',
    [frameKey('rin', 'neutral', 'open')]: '/data/n-open.png',
    [frameKey('rin', 'happy', 'closed')]: '/data/studio/happy.png',
    [frameKey('rin', 'happy', 'half')]: '/data/h-half.png',
    [frameKey('rin', 'sad', 'closed')]: '/data/s-closed.png',
    'frames:rin:face': '{"x":1,"y":2,"width":3,"height":4}',
    [frameKey('yui', 'sad', 'open')]: '/data/yui.png',
  };

  it('lists only what was drawn: not her sprite, nor a Studio picture taken as a face', () => {
    const posed = (e: string) => (e === 'happy' ? '/data/studio/happy.png' : null);
    expect(drawnFrames('rin', assets, posed).map((f) => f.key)).toEqual([frameKey('rin', 'neutral', 'open'), frameKey('rin', 'happy', 'half'), frameKey('rin', 'sad', 'closed')]);
  });

  it('takes the mouths drawn over a face along with it', () => {
    expect(keysToRedraw('rin', 'sad', 'closed')).toEqual([frameKey('rin', 'sad', 'closed'), frameKey('rin', 'sad', 'half'), frameKey('rin', 'sad', 'open')]);
    expect(keysToRedraw('rin', 'neutral', 'open')).toEqual([frameKey('rin', 'neutral', 'open')]);
  });

  it('describes the headmaster with his beard, and redraws his mouth gently', () => {
    expect(HEADMASTER_SPRITE.tags).toMatch(/goatee/);
    expect(HEADMASTER_SPRITE.tags).toMatch(/mustache/);
    expect(HEADMASTER_SPRITE.negative).toMatch(/lipstick/);
    expect(HEADMASTER_SPRITE.mouthDenoise?.open).toBeLessThan(0.7);
    expect(HEADMASTER_SPRITE.mouthDenoise?.half).toBeLessThan(0.6);
  });
});

describe('framesOf', () => {
  it('finds her frames, and keeps the same object while only other assets change', () => {
    const assets = { 'frames:mio:neutral:closed': '/a.png', 'frames:mio:happy:open': '/b.png', 'frames:mio:base': '{}', 'frames:kai:neutral:closed': '/c.png', 'story:x': '{}' };
    const first = framesOf(assets, 'mio');
    expect(first).toEqual({ 'frames:mio:neutral:closed': '/a.png', 'frames:mio:happy:open': '/b.png' });
    expect(framesOf({ ...assets, 'story:x': '{"changed":1}' }, 'mio')).toBe(first);
    const redrawn = framesOf({ ...assets, 'frames:mio:happy:open': '/b2.png' }, 'mio');
    expect(redrawn).not.toBe(first);
    expect(redrawn['frames:mio:happy:open']).toBe('/b2.png');
  });
});
