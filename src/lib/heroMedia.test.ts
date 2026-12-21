import { describe, expect, it } from 'vitest';
import { heroOptions, heroView, pickHero } from './heroMedia';

const art = { splash: '/s.webp', sprite: '/p.webp', scene: '/c.webp' };
const assets = { 'frames:rin:happy:closed': '/frames/happy.png', 'frames:rin:sad:closed': '/frames/sad.png' };

describe('heroOptions', () => {
  it('offers what she has', () => {
    const values = heroOptions(art, assets, 'rin').map((o) => o.value);
    expect(values).toEqual(['splash', 'animated', 'animated:happy', 'animated:sad', 'sprite', 'face:happy', 'face:sad', 'scene']);
  });
  it('offers less with less art', () => {
    expect(heroOptions({ splash: '/s', sprite: null, scene: null }, {}, 'x').map((o) => o.value)).toEqual(['splash']);
    expect(heroOptions({ splash: null, sprite: null, scene: null }, {}, 'x')).toEqual([]);
  });
});

describe('pickHero', () => {
  const options = heroOptions(art, assets, 'rin');
  it('keeps a choice she has, and else takes the first', () => {
    expect(pickHero('sprite', options)).toBe('sprite');
    expect(pickHero('animated:annoyed', options)).toBe('splash');
    expect(pickHero('x', [])).toBeNull();
  });
});

describe('heroView', () => {
  it('draws each choice', () => {
    expect(heroView('splash', art, assets, 'rin')).toMatchObject({ kind: 'image', src: '/s.webp', cutout: false });
    expect(heroView('animated:happy', art, assets, 'rin')).toMatchObject({ kind: 'animated', expression: 'happy', cutout: true });
    expect(heroView('face:happy', art, assets, 'rin')).toMatchObject({ kind: 'image', src: '/frames/happy.png', file: true });
    expect(heroView('face:annoyed', art, assets, 'rin')).toMatchObject({ src: '/p.webp' });
    expect(heroView('scene', art, assets, 'rin')?.cutout).toBe(false);
  });
  it('draws nothing she has no art for', () => {
    expect(heroView('splash', { splash: null, sprite: null, scene: null }, {}, 'x')).toBeNull();
  });
});
