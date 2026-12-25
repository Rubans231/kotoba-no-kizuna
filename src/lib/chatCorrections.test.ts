import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What the model answers to the next chat turn. */
let answer = '';
/** The system prompt of the last chat turn. */
let prompt = '';
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn((command: string, args?: { systemPrompt?: string }) => {
    if (command !== 'send_chat_message') return Promise.resolve(null);
    prompt = args?.systemPrompt ?? '';
    return Promise.resolve(answer);
  }),
}));
vi.mock('./subjectDb', async (original) => ({ ...(await original<object>()), upsertMessage: vi.fn(async () => {}) }));
// Cards, bond and progress are saved in the background: to nowhere here.
vi.mock('@tauri-apps/plugin-sql', () => ({ default: { load: async () => ({ execute: async () => ({ rowsAffected: 0 }), select: async () => [] }) } }));

const { useBoundStore } = await import('../store/useBoundStore');
const { sendDraft, tidyCorrections } = await import('./chat');
const { CORRECTION_TAG } = await import('./studyActions');
const { defaultRelationshipStats } = await import('./relationship');

const CHARACTER = 'rin_slang';
const INSTANCE = `inst_${CHARACTER}`;

function setUp(language: string): string {
  const subject = { id: 'subject_test', name: language ? 'Japanese' : 'Optics', description: '', level: '', topics: [], language, deckId: 'deck_test', schedule: [], createdAt: '' };
  useBoundStore.setState({
    subjects: [subject],
    decks: { deck_test: { id: 'deck_test', name: subject.name, parentId: null } as never },
    cards: {},
    companions: {
      [INSTANCE]: { instanceId: INSTANCE, characterId: CHARACTER, affectionLevel: 1, affectionXp: 0, relationshipStats: defaultRelationshipStats(), currentOutfitId: 'default', isFavorite: false, unlockedVoiceLines: [], updatedAt: '' } as never,
    },
    conversations: {},
    activity: {},
  });
  return `${subject.id}:${INSTANCE}`;
}

const reply = (corrections: unknown, fixed: unknown = [], vocab: unknown[] = []) =>
  JSON.stringify({
    player_tone: 'neutral',
    corrections,
    fixed,
    expression: 'neutral',
    speech: 'Almost!',
    delivery: 'warm',
    translation: 'Almost!',
    vocab_introduced: vocab,
    relationship_delta: { affection: 0, trust: 0, respect: 0, comfort: 0, friendship: 0, study_compatibility: 0, shared_memories: 0 },
    player_state: 'unclear',
    answer_check: 'none',
  });

async function say(chat: string, text: string) {
  useBoundStore.getState().setDraft(chat, text);
  await sendDraft(chat, { lookUp: false });
}

const cards = () => Object.values(useBoundStore.getState().cards);

describe('putting the player right', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps only real corrections, at most two', () => {
    expect(
      tidyCorrections([
        { said: ' 私は学生がです ', better: '私は学生です', why: 'One particle.' },
        { said: 'same', better: 'same', why: '' },
        { said: '', better: 'x', why: '' },
        { said: 'a', better: 'b' },
        { said: 'c', better: 'd', why: 'e' },
      ]),
    ).toEqual([
      { said: '私は学生がです', better: '私は学生です', why: 'One particle.' },
      { said: 'a', better: 'b', why: '' },
    ]);
    expect(tidyCorrections(undefined)).toEqual([]);
  });

  it('in a language: shows the sentence said better under theirs, and makes a card of it', async () => {
    const chat = setUp('ja');
    answer = reply([{ said: '私は学生がです', better: '私は学生です', why: 'です already says "am"; no が.' }]);
    await say(chat, '私は学生がです');

    const [mine] = useBoundStore.getState().conversations[chat];
    expect(mine.details.corrections).toEqual([{ said: '私は学生がです', better: '私は学生です', why: 'です already says "am"; no が.' }]);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).toMatchObject({ front: 'Say it better: 私は学生がです', back: '私は学生です', tags: [CORRECTION_TAG] });
  });

  it('in any other subject: the idea put right', async () => {
    const chat = setUp('');
    answer = reply([{ said: 'refraction is light bouncing off a mirror', better: 'Refraction is light bending as it passes into another medium.', why: 'Bouncing off is reflection.' }]);
    await say(chat, 'so refraction is light bouncing off a mirror?');
    expect(cards()[0]).toMatchObject({ front: 'Put it right: refraction is light bouncing off a mirror', tags: [CORRECTION_TAG] });
  });

  it('nothing when there was nothing wrong', async () => {
    const chat = setUp('ja');
    answer = reply([]);
    await say(chat, '私は学生です');
    expect(useBoundStore.getState().conversations[chat][0].details.corrections).toBeUndefined();
    expect(cards()).toEqual([]);
  });
});

describe('getting a practised mistake right', () => {
  /** Makes a correction card, as a first chat in which she put them right. */
  async function mistakeInDeck(chat: string) {
    answer = reply([{ said: '私は学生がです', better: '私は学生です', why: 'No が before です.' }]);
    await say(chat, '私は学生がです');
    expect(cards()).toHaveLength(1);
  }

  it('she is told of it, by number', async () => {
    const chat = setUp('ja');
    await mistakeInDeck(chat);
    answer = reply([]);
    await say(chat, 'こんにちは');
    expect(prompt).toContain('MISTAKES THEY ARE PRACTISING');
    expect(prompt).toContain('1. they said "私は学生がです"; right: "私は学生です"');
  });

  it('takes its card out of the deck, and says so under their message', async () => {
    const chat = setUp('ja');
    await mistakeInDeck(chat);
    answer = reply([], [1]);
    await say(chat, '兄は先生です');
    expect(cards()).toEqual([]);
    const mine = useBoundStore.getState().conversations[chat].at(-2)!;
    expect(mine.details.mastered).toEqual(['私は学生です']);
  });

  it('ignores numbers that name nothing', async () => {
    const chat = setUp('ja');
    await mistakeInDeck(chat);
    answer = reply([], [5, 0, -1]);
    await say(chat, '兄は先生です');
    expect(cards()).toHaveLength(1);
    expect(useBoundStore.getState().conversations[chat].at(-2)!.details.mastered).toBeUndefined();
  });

  it('without mistakes being practised, she is told none', async () => {
    const chat = setUp('ja');
    answer = reply([]);
    await say(chat, 'こんにちは');
    expect(prompt).not.toContain('MISTAKES THEY ARE PRACTISING');
    expect(prompt).toContain('fixed: always []');
  });
});

describe('a word already taught', () => {
  const ODAYAKA = { word: '穏やか', reading: 'おだやか', meaning: 'calm', nuance: '', mnemonic: '', related_words: [] };

  it('is not taught again: she is told so, and it is not shown as new a second time', async () => {
    const chat = setUp('ja');
    answer = reply([], [], [ODAYAKA]);
    await say(chat, '穏やかって何？');
    const first = useBoundStore.getState().conversations[chat].at(-1)!;
    expect(first.details.vocab?.map((v) => v.word)).toEqual(['穏やか']);

    // She lists it again, as in the screenshot: told it was taught, and not shown as new.
    answer = reply([], [], [ODAYAKA]);
    await say(chat, 'しましょう');
    expect(prompt).toContain('ALREADY TAUGHT LATELY: 穏やか.');
    expect(useBoundStore.getState().conversations[chat].at(-1)!.details.vocab).toEqual([]);
    expect(cards()).toHaveLength(1);
  });
});

describe('checked against the message itself', () => {
  it('drops a correction, and a "got it right", that belong to another message (例えば？ in the screenshot)', async () => {
    const chat = setUp('ja');
    answer = reply([{ said: '日本人ならどうやって断れるんですか', better: '日本人のやり方で、どうやって断れますか？', why: 'More natural.' }]);
    await say(chat, '日本人ならどうやって断れるんですか');
    expect(cards()).toHaveLength(1);

    // The model mixes up the turns: it corrects the old sentence again and calls it mastered.
    answer = reply([{ said: '日本人ならどうやって断れるんですか', better: 'x', why: '' }], [1]);
    await say(chat, '例えば？');
    const mine = useBoundStore.getState().conversations[chat].at(-2)!;
    expect(mine.text).toBe('例えば？');
    expect(mine.details.corrections).toBeUndefined();
    expect(mine.details.mastered).toBeUndefined();
    expect(cards()).toHaveLength(1);
  });

  it('she is told it is one conversation, to carry on from', async () => {
    const chat = setUp('ja');
    answer = reply([]);
    await say(chat, 'こんにちは');
    expect(prompt).toContain('ONE CONVERSATION');
    expect(prompt).toContain('they said nothing');
  });
});
