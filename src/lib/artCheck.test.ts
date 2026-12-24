import { describe as suite, expect, it } from 'vitest';
import { assetOwner, describe, findMissing, isPath, pathsToCheck } from './artCheck';
import { emptyCharacterArt } from '../core/types/characterArt';
import type { StudioState } from '../core/types/studio';

const studio = (id: string, base: string | null, training: string[]): StudioState => ({
  characterId: id,
  stage: 'ready',
  triggerWord: 't',
  designPrompt: null,
  designTags: null,
  baseImagePath: base,
  viewProfilePaths: [],
  trainingSetPaths: training.map((path) => ({ path, framing: 'close_up' as const })),
  loraPath: null,
  errorMessage: null,
  updatedAt: '',
});

const snapshot = {
  owned: ['mio', 'kai'],
  characterArt: {
    mio: { ...emptyCharacterArt('mio'), spriteImagePath: '/d/mio-sprite.png', splashImagePath: '/d/mio-splash.png', chatBackgroundImagePath: '/d/mio-scene.png' },
    gone: { ...emptyCharacterArt('gone'), spriteImagePath: '/d/gone-sprite.png' },
  },
  studioStates: { mio: studio('mio', '/d/mio-base.png', ['/d/mio-t1.png']), kai: studio('kai', '/d/kai-base.png', ['/d/kai-t1.png']) },
  generatedAssets: {
    'frames:mio:happy:open': '/d/mio-happy.png',
    'chibi:kai:idle': '/d/kai-idle.png',
    'shop:tea': '/d/tea.png',
    'pool:3:x': '{"characterId":"x"}',
    'face:mio': '{"x":1}',
  },
  name: (id: string) => id.toUpperCase(),
};

suite('missing pictures', () => {
  it('tells paths from JSON', () => {
    expect(isPath('/home/robin/a.png')).toBe(true);
    expect(isPath('C:\\Users\\r\\a.png')).toBe(true);
    expect(isPath('{"x":1}')).toBe(false);
    expect(isPath(null)).toBe(false);
  });

  it('knows whose an asset is', () => {
    expect(assetOwner('frames:mio:happy:open')).toBe('mio');
    expect(assetOwner('chibi:kai:idle')).toBe('kai');
    expect(assetOwner('shop:tea')).toBeNull();
  });

  it('checks only owned characters and files', () => {
    const paths = pathsToCheck(snapshot);
    expect(paths).toContain('/d/mio-sprite.png');
    expect(paths).toContain('/d/kai-t1.png');
    expect(paths).toContain('/d/tea.png');
    expect(paths).not.toContain('/d/gone-sprite.png');
    expect(paths.some((p) => p.startsWith('{'))).toBe(false);
  });

  it('groups what is gone by character', () => {
    const check = findMissing(snapshot, new Set(['/d/mio-sprite.png', '/d/mio-splash.png', '/d/mio-happy.png', '/d/mio-base.png', '/d/tea.png']));
    const mio = check.characters.find((c) => c.characterId === 'mio')!;
    expect(mio.art).toEqual(['spriteImagePath', 'splashImagePath']);
    expect(mio.studio).toEqual(['/d/mio-base.png']);
    expect(mio.designLost).toBe(false);
    expect(mio.assets).toEqual(['frames:mio:happy:open']);
    expect(check.otherAssets).toEqual(['shop:tea']);
    expect(check.characters.some((c) => c.characterId === 'kai')).toBe(false);
    expect(describe(mio)).toBe('sprite, splash art, 1 Studio image and 1 animation frame');
  });

  it('knows when nothing of a design is left', () => {
    const check = findMissing(snapshot, new Set(['/d/kai-base.png', '/d/kai-t1.png']));
    expect(check.characters[0].designLost).toBe(true);
    expect(describe(check.characters[0])).toBe('her design');
  });

  it('finds nothing when everything is there', () => {
    expect(findMissing(snapshot, new Set()).characters).toEqual([]);
  });
});
