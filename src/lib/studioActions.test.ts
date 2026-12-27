import { beforeEach, describe, expect, it, vi } from 'vitest';

const drawn: { prompt: string; kind: string }[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: { positivePrompt: string; kind: string }) => {
    if (command !== 'generate_character_image') return null;
    drawn.push({ prompt: args.positivePrompt, kind: args.kind });
    return `/x/${drawn.length}.png`;
  }),
}));
vi.mock('./db', async (original) => Object.fromEntries(Object.keys((await original()) as object).map((name) => [name, vi.fn(async () => undefined)])));
vi.mock('./artQueue', () => ({ queueMissingArt: vi.fn() }));
vi.mock('./studioQueue', () => ({ processStudio: vi.fn() }));
vi.mock('./loraTraining', () => ({ processLoraTraining: vi.fn() }));
const { approveDesign, approveSet, redrawSprite } = await import('./studioActions');
const { useBoundStore } = await import('../store/useBoundStore');
const { emptyCharacterArt } = await import('../core/types/characterArt');
const { EMOTIONS } = await import('./emotionSet');

const mio = { characterId: 'mio', displayName: 'Mio', visualDesignPrompt: 'blue hair', visualTags: 'blue hair' };
const art = () => useBoundStore.getState().characterArt.mio;
const start = (loraEnabled: boolean, stage: string) =>
  useBoundStore.setState((s) => ({
    proceduralCharacters: { mio: mio as never },
    studioStates: { mio: { characterId: 'mio', stage, baseImagePath: '/x/base.png', viewProfilePaths: [], trainingSetPaths: EMOTIONS.map((expression) => ({ path: `/x/${expression}.png`, framing: 'upper_body', expression })), errorMessage: null } as never },
    characterArt: { mio: { ...emptyCharacterArt('mio'), spriteImagePath: '/x/sprite.png', spriteSource: 'ipadapter' } },
    settings: { ...s.settings, loraEnabled, generationPaused: true },
  }));

describe('approving a companion in the Studio', () => {
  beforeEach(() => void (drawn.length = 0));

  it('keeps the chat sprite that was approved; with a LoRA it is drawn again from it', () => {
    start(false, 'set_review');
    approveSet('mio');
    expect(useBoundStore.getState().studioStates.mio.stage).toBe('ready');
    expect(art().spriteSource).toBe('ipadapter');
    start(true, 'set_review');
    approveSet('mio');
    expect(art().spriteSource).toBe('none');
  });

  it('has the sprite of an earlier design drawn again', () => {
    start(false, 'design_review');
    approveDesign('mio');
    expect(art().spriteSource).toBe('none');
  });

  it('draws the sprite again with what the player wants otherwise', async () => {
    start(false, 'set_review');
    await redrawSprite('mio', 'hands behind the back');
    expect(drawn).toHaveLength(1);
    expect(drawn[0].prompt).toMatch(/^hands behind the back, .*blue hair/);
    expect(art().spriteImagePath).toBe('/x/1.png');
    expect(useBoundStore.getState().studioJobs['mio:sprite']).toBeFalsy();
  });
});
