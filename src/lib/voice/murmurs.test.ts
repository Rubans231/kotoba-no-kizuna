import { beforeEach, describe, expect, it, vi } from 'vitest';

const played: unknown[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: unknown) => {
    if (command === 'play_murmur') played.push(args);
    return null;
  }),
}));

const { useBoundStore } = await import('../../store/useBoundStore');
const { cleanMurmurs, murmursOutdated, murmur, murmurId, murmurKind, murmurPrompt, murmurVoices, pickLine } = await import('./murmurs');

const at = (info: Partial<Parameters<typeof murmurKind>[0]>) => ({ moment: 'after' as const, spokenMs: 2000, answeringHer: false, sinceLastMs: 60_000, random: 0, ...info });

describe('which murmur fits', () => {
  it('while they talk: a "mhm", then "yeah, yeah" once they have talked a while; never too early', () => {
    expect(murmurKind(at({ moment: 'during', spokenMs: 2000 }), 'normal')).toBe('listening');
    expect(murmurKind(at({ moment: 'during', spokenMs: 6000 }), 'normal')).toBe('agreeing');
    expect(murmurKind(at({ moment: 'during', spokenMs: 900 }), 'normal')).toBeNull();
  });

  it('after they finish: thinking over an answer to her question, interested in a story', () => {
    expect(murmurKind(at({ answeringHer: true }), 'normal')).toBe('thinking');
    expect(murmurKind(at({ spokenMs: 6000 }), 'normal')).toBe('interested');
    expect(murmurKind(at({ spokenMs: 2000 }), 'normal')).toBe('agreeing');
    expect(murmurKind(at({ spokenMs: 500 }), 'normal')).toBeNull();
  });

  it('not right after another, not when off, and less often when sparing', () => {
    expect(murmurKind(at({ sinceLastMs: 1000 }), 'lively')).toBeNull();
    expect(murmurKind(at({}), 'off')).toBeNull();
    expect(murmurKind(at({ random: 0.6 }), 'sparing')).toBeNull();
    expect(murmurKind(at({ random: 0.6 }), 'normal')).not.toBeNull();
  });

  it('never the same line twice in a row', () => {
    for (const random of [0, 0.5, 0.99]) expect(pickLine(3, 1, random)).not.toBe(1);
    expect(pickLine(1, 0, 0.5)).toBe(0);
  });
});

describe('writing them', () => {
  it('asks for her own, in the language, Japanese in its own script', () => {
    const prompt = murmurPrompt({ displayName: 'Rin', personality: 'Teasing.', speechStyle: 'Slangy.' }, 'ja');
    expect(prompt).toContain('Japanese');
    expect(prompt).toContain('never in Latin letters');
    expect(prompt).toContain('"thinking"');
  });

  it('keeps short, different ones; nothing if a kind is missing', () => {
    const lines = cleanMurmurs({ listening: ['うん', 'うん', '「へえ」', 'this is far too long to be a murmur at all'], agreeing: ['そうそう'], interested: ['マジで?'], thinking: ['うーん'] });
    expect(lines?.listening).toEqual(['うん', 'へえ']);
    expect(cleanMurmurs({ listening: ['うん'] })).toBeNull();
  });

  it('in a language with a script of its own, drops those that slipped into English, and knows a set written in English', () => {
    const lines = cleanMurmurs({ listening: ['うん', 'mhm'], agreeing: ['そうそう'], interested: ['へえ'], thinking: ['うーん'] }, 'ja');
    expect(lines?.listening).toEqual(['うん']);
    expect(cleanMurmurs({ listening: ['mhm'], agreeing: ['yeah'], interested: ['oh?'], thinking: ['hmm'] }, 'ja')).toBeNull();
    expect(murmursOutdated({ listening: ['mhm'], agreeing: ['yeah'], interested: ['oh?'], thinking: ['うーん'] }, 'ja')).toBe(true);
    expect(murmursOutdated({ listening: ['うん'], agreeing: ['そうそう'], interested: ['へえ'], thinking: ['うーん'] }, 'ja')).toBe(false);
    expect(murmursOutdated({ listening: ['mhm'], agreeing: ['yeah'], interested: ['oh?'], thinking: ['hmm'] }, 'en')).toBe(false);
  });
});

describe('saying one', () => {
  const CHAT = 'subject_ja:inst_rin';
  let now = 1_000_000;

  beforeEach(() => {
    played.length = 0;
    now += 60_000; // Long after the last one.
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const lines = { listening: ['うん', 'うんうん'], agreeing: ['そうそう'], interested: ['へえ'], thinking: ['うーん'] };
    const voiced = Object.fromEntries(
      Object.entries(lines).flatMap(([kind, texts]) => texts.map((text, i) => [`murmurvoice:rin_slang:ja:${kind}.${i}`, JSON.stringify({ v: 1, text, path: `/voices/${kind}${i}.wav` })])),
    );
    useBoundStore.setState((s) => ({
      subjects: [{ id: 'subject_ja', name: 'Japanese', description: '', level: '', topics: [], language: 'ja', deckId: 'd', schedule: [], createdAt: '' }],
      companions: { inst_rin: { instanceId: 'inst_rin', characterId: 'rin_slang' } as never },
      conversations: { [CHAT]: [{ id: 'q', conversationId: CHAT, sender: 'companion', text: '昨日は何をしたの？', translation: '', details: {}, createdAt: '' }] },
      generatedAssets: { 'murmurs:rin_slang:ja': JSON.stringify({ v: 1, lines }), ...voiced },
      speaking: null,
      settings: { ...s.settings, voice: { ...s.settings.voice, headphones: false, murmurs: 'normal' } },
    }));
  });

  it('after an answer to her question: her "thinking" one, with her lips moving, then done', async () => {
    const saying = murmur(CHAT, 'after', 3000);
    expect(useBoundStore.getState().speaking).toEqual({ id: murmurId(CHAT), state: 'playing' });
    await saying;
    expect(played).toEqual([expect.objectContaining({ path: '/voices/thinking0.wav' })]);
    expect(useBoundStore.getState().speaking).toBeNull();
  });

  it('while they talk, only with headphones', async () => {
    await murmur(CHAT, 'during', 3000);
    expect(played).toEqual([]);
    useBoundStore.setState((s) => ({ settings: { ...s.settings, voice: { ...s.settings.voice, headphones: true } } }));
    await murmur(CHAT, 'during', 3000);
    expect(played).toEqual([expect.objectContaining({ path: '/voices/listening0.wav' })]);
  });

  it('not over her own voice, and never for the headmaster', async () => {
    useBoundStore.setState({ speaking: { id: 'reply', state: 'playing' } });
    await murmur(CHAT, 'after', 3000);
    await murmur('headmaster', 'after', 3000);
    expect(played).toEqual([]);
  });
});

describe('making them in the background', () => {
  const running = { state: 'running', problem: null } as never;
  beforeEach(() => {
    useBoundStore.setState((s) => ({
      engines: { llm: running, voice: running },
      subjects: [{ id: 'subject_ja', name: 'Japanese', description: '', level: '', topics: [], language: 'ja', deckId: 'd', schedule: [], createdAt: '' }],
      companions: { inst_rin: { instanceId: 'inst_rin', characterId: 'rin_slang' } as never },
      conversations: { 'subject_ja:inst_rin': [{ id: 'q', conversationId: 'subject_ja:inst_rin', sender: 'companion', text: 'やあ', translation: '', details: {}, createdAt: '' }] },
      generatedAssets: {},
      settings: { ...s.settings, voice: { ...s.settings.voice, murmurs: 'normal' } },
    }));
  });

  it('writes hers first for whom the player talks with, in that language, then voices each', async () => {
    expect((await murmurVoices.missing()).map((t) => t.key)).toEqual(['murmurs:rin_slang:ja']);
    const lines = { listening: ['うん'], agreeing: ['そうそう'], interested: ['へえ'], thinking: ['うーん'] };
    useBoundStore.setState({ generatedAssets: { 'murmurs:rin_slang:ja': JSON.stringify({ v: 1, lines }) } });
    expect((await murmurVoices.missing()).map((t) => t.key)).toEqual([
      'murmurvoice:rin_slang:ja:listening.0',
      'murmurvoice:rin_slang:ja:agreeing.0',
      'murmurvoice:rin_slang:ja:interested.0',
      'murmurvoice:rin_slang:ja:thinking.0',
    ]);
  });

  it('nothing when murmurs are off', async () => {
    useBoundStore.setState((s) => ({ settings: { ...s.settings, voice: { ...s.settings.voice, murmurs: 'off' } } }));
    expect(await murmurVoices.missing()).toEqual([]);
  });
});
