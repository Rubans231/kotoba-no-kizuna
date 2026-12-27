import { describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const { aboutHowLong, barStage, progressText, seatAtBar, stageOf } = await import('./barStage');
const { poolArt } = await import('./generation/companionPool');
const { splashCutouts } = await import('./generation/splashCutouts');
const { useBoundStore } = await import('../store/useBoundStore');
const { emptyCharacterArt } = await import('../core/types/characterArt');

describe('getting the bar ready', () => {
  it('says how long, as a person would', () => {
    expect([aboutHowLong(0), aboutHowLong(12), aboutHowLong(75), aboutHowLong(600)]).toEqual(['almost there', 'about 10 seconds', 'about a minute', 'about 10 minutes']);
  });
  it('says what is left', () => {
    const steps = [
      { part: 'picture' as const, label: 'Pictures', done: 3, total: 3 },
      { part: 'voice' as const, label: 'Voices', done: 12, total: 37 },
    ];
    expect(progressText(steps, 100)).toBe('Still to make: voices 12/37. About 2 minutes left.');
  });

  it('has the splash art of whoever may be won drawn ahead, after her sprite', async () => {
    const mio = { characterId: 'mio', displayName: 'Mio', rarity: 4, visualTags: '', archetype: 'idol' } as never;
    useBoundStore.setState((s) => ({
      generatedAssets: { 'pool:4:mio': JSON.stringify(mio) },
      characterArt: { mio: emptyCharacterArt('mio') },
      engines: { ...s.engines, comfy: { state: 'external', problem: null } as never },
      settings: { ...s.settings, generationPaused: true },
    }));
    const splash = () => stageOf(mio).steps.find((step) => step.part === 'splash');
    const keys = async (producer: typeof poolArt) => (await producer.missing()).map((task) => task.key);
    const has = (art: object) => useBoundStore.setState((s) => ({ characterArt: { mio: { ...s.characterArt.mio, ...art } } }));
    seatAtBar(mio);
    expect(splash()).toMatchObject({ done: 0, total: 1 });
    expect(await keys(poolArt)).toEqual(['poolsprite:mio']);
    expect(await keys(barStage)).toEqual(['barseat:mio:sprite']);
    has({ spriteImagePath: '/x/sprite.png' });
    expect(await keys(poolArt)).toEqual(['poolsplash:mio']);
    expect((await keys(barStage))[0]).toBe('barseat:mio:splash');
    has({ splashImagePath: '/x/splash.png' });
    expect(splash()).toMatchObject({ done: 1, total: 1 });
    expect(await keys(poolArt)).toEqual([]);
    // And her silhouette, for the reel to stop on.
    expect(await keys(splashCutouts)).toContain('splashcut:mio:splash.png');
  });
});
