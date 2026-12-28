import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { command: string; args: Record<string, unknown> }[] = [];
/** Commands that fail, and why. */
let failing: Record<string, string> = {};
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (failing[command] && !(command === 'generate_character_image' && !args.cutout)) throw new Error(failing[command]);
    if (command === 'render_speech_file') return [`/voice/${calls.length}.wav`, 1];
    if (command === 'find_face') return { x: 1, y: 1, width: 10, height: 10 };
    return `/x/${calls.length}.png`;
  }),
}));
vi.mock('../db', async (original) => Object.fromEntries(Object.keys((await original()) as object).map((name) => [name, vi.fn(async () => undefined)])));
vi.mock('../generation/quiet', () => ({ waitForQuiet: async () => undefined }));
vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(4) }));

const { useBoundStore } = await import('../../store/useBoundStore');
const { addProducer, resumeGeneration } = await import('../generation/queue');
const { stories } = await import('./producer');
const { silentLines } = await import('./story');
type Story = import('./story').Story;
addProducer(stories);

const engine = { problem: null, state: 'external' };
let made = 0;
/** A story of Aoi's, as it is once it is written; a new one each time. */
const written = (more: Partial<Story> = {}): Story => ({
  id: `s${++made}`, kind: 'story', subjectId: null, title: 'T', lesson: '', cast: ['aoi_grammar'], places: [{ id: 'p', look: 'a park' }], props: [], takeaways: [], status: 'drawing', createdAt: '', seen: false,
  scenes: [{ place: 'p', beats: [{ kind: 'line', who: 'aoi_grammar', say: 'Hi!', mood: 'happy' }, { kind: 'line', who: 'narrator', say: 'It rained.', mood: 'neutral' }, { kind: 'line', who: 'aoi_grammar', say: 'Oh.', mood: 'sad' }] }],
  ...more,
});
const start = (story: Story, engines: object) =>
  useBoundStore.setState((s) => ({ generatedAssets: { [`story:${story.id}`]: JSON.stringify(story) }, companions: { a: { instanceId: 'a', characterId: 'aoi_grammar' } } as never, engines: engines as never, settings: { ...s.settings, loraEnabled: false } }));
const assets = () => useBoundStore.getState().generatedAssets;
const now = (story: Story) => JSON.parse(assets()[`story:${story.id}`]) as Story;
/** Until there is nothing left to make: idle, and still so a while later. */
const makeAll = async () => {
  resumeGeneration();
  let before = '';
  await vi.waitFor(
    () => {
      const state = `${calls.length} ${JSON.stringify(assets())}`;
      const still = state === before && !useBoundStore.getState().generation.running;
      before = state;
      expect(still).toBe(true);
    },
    { timeout: 9000, interval: 60 },
  );
};
const did = (command: string) => calls.filter((c) => c.command === command);

describe('making a story', () => {
  beforeEach(() => {
    calls.length = 0;
    failing = {};
  });

  it('goes from step to step until it is ready: the place, how she stands in it, her voice; then her lips', async () => {
    const story = written();
    start(story, { comfy: engine, voice: engine });
    await makeAll();
    expect(now(story).status).toBe('ready');
    expect(silentLines(now(story))).toEqual([]);
    // Narration isn't voiced.
    expect(did('render_speech_file')).toHaveLength(2);
    for (const mood of ['neutral', 'happy', 'sad']) for (const mouth of ['closed', 'half', 'open']) expect(assets()[`frames:aoi_grammar:story:${mood}:${mouth}`]).toMatch(/^\/x\//);
    // Only the moods it uses.
    expect(assets()['frames:aoi_grammar:story:annoyed:closed']).toBeUndefined();
    const poses = did('generate_character_image').filter((c) => c.args.cutout);
    expect(poses).toHaveLength(3);
    // After her, though nothing was trained and she has no training images.
    for (const { args } of poses) {
      expect(args.referenceImagePaths).toHaveLength(1);
      expect(args.positivePrompt).toContain('cowboy shot');
    }
  });

  it('draws her once: the next story has her already', async () => {
    const story = written();
    start(story, { comfy: engine, voice: engine });
    await makeAll();
    calls.length = 0;
    const next = written();
    useBoundStore.setState((s) => ({ generatedAssets: { ...s.generatedAssets, [`story:${next.id}`]: JSON.stringify(next) } }));
    await makeAll();
    expect(now(next).status).toBe('ready');
    expect(did('generate_character_image').filter((c) => c.args.cutout)).toHaveLength(0);
  });

  it('gives a story that was finished without a voice engine its voices later, and leaves it watched', async () => {
    const story = written();
    start(story, { voice: { problem: 'not installed', state: 'stopped' } });
    await makeAll();
    expect(now(story).status).toBe('ready');
    expect(silentLines(now(story))).toHaveLength(2);
    useBoundStore.setState((s) => ({ engines: { voice: engine } as never, generatedAssets: { ...s.generatedAssets, [`story:${story.id}`]: JSON.stringify({ ...now(story), seen: true }) } }));
    await makeAll();
    expect(silentLines(now(story))).toEqual([]);
    expect(now(story).seen).toBe(true);
  });

  it("waits to hear about the voice engine, instead of being finished without", async () => {
    const story = written();
    start(story, {});
    await makeAll();
    expect(now(story).status).toBe('drawing');
  });

  it('goes on with her chat sprite when a pose cannot be drawn', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 400 });
    const story = written();
    start(story, { comfy: engine, voice: engine });
    failing = { generate_character_image: 'out of memory' };
    await makeAll();
    vi.useRealTimers();
    expect(now(story).status).toBe('ready');
    expect(silentLines(now(story))).toEqual([]);
  });
});
