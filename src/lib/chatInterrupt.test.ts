import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The model's reply, held until the test lets it go; cancel_chat_message rejects it, as the backend does. */
let reply: { resolve: (raw: string) => void; reject: (err: Error) => void } | null = null;
let replySent: () => void = () => {};
const calls: { command: string; args: Record<string, unknown> }[] = [];

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn((command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'send_chat_message') {
      return new Promise((resolve, reject) => {
        reply = { resolve, reject };
        replySent();
      });
    }
    if (command === 'cancel_chat_message') reply?.reject(new Error('Cancelled.'));
    return Promise.resolve(null);
  }),
}));
vi.mock('./subjectDb', async (original) => ({ ...(await original<object>()), upsertMessage: vi.fn(async () => {}), deleteMessage: vi.fn(async () => {}) }));

const { useBoundStore } = await import('../store/useBoundStore');
const { interruptNote, sendNote } = await import('./chat');
const { defaultRelationshipStats } = await import('./relationship');

const CHARACTER = 'rin_slang';
const INSTANCE = `inst_${CHARACTER}`;
const CHAT = `subject_test:${INSTANCE}`;
const NOTE = "[The player hasn't answered your question.]";
const ANSWER = JSON.stringify({ speech: 'Hello?', translation: '', vocab_introduced: [], expression: 'neutral' });

/** Starts a note; once her reply to it is being written, gives the promise of the whole turn (wrapped: awaiting it would wait for the turn). */
async function noteBeingAnswered(): Promise<{ done: Promise<void> }> {
  const written = new Promise<void>((resolve) => (replySent = resolve));
  const done = sendNote(CHAT, NOTE);
  await Promise.race([written, done]);
  if (activity()?.error) throw new Error(`No reply was asked for: ${activity()?.error}`);
  return { done };
}

const messages = () => useBoundStore.getState().conversations[CHAT] ?? [];
const activity = () => useBoundStore.getState().activity[CHAT];

beforeEach(() => {
  calls.length = 0;
  reply = null;
  useBoundStore.setState({
    subjects: [{ id: 'subject_test', name: 'Test', description: '', level: '', topics: [], language: 'en', deckId: 'deck_test', schedule: [], createdAt: '' }],
    companions: {
      [INSTANCE]: {
        instanceId: INSTANCE,
        characterId: CHARACTER,
        affectionLevel: 1,
        affectionXp: 0,
        relationshipStats: defaultRelationshipStats(),
        currentOutfitId: 'default',
        isFavorite: false,
        unlockedVoiceLines: [],
        updatedAt: '',
      } as never,
    },
    conversations: {},
    activity: {},
  });
});

describe('cutting in while she reacts to a silence', () => {
  it('calls her reply off, takes the note back, and leaves the chat free, without an error', async () => {
    const { done } = await noteBeingAnswered();
    expect(messages().map((m) => m.text)).toEqual([NOTE]);
    expect(activity()?.busy).toBe(true);

    interruptNote(CHAT);
    await done;

    const sent = calls.find((c) => c.command === 'send_chat_message')!;
    expect(calls).toContainEqual({ command: 'cancel_chat_message', args: { requestId: sent.args.requestId } });
    expect(messages()).toEqual([]);
    expect(activity()).toMatchObject({ busy: false, error: null });
  });

  it('drops a reply that comes back before the cancel takes effect', async () => {
    const { done } = await noteBeingAnswered();
    const late = reply!;
    reply = null; // The cancel finds nothing to reject: the reply is already on its way.
    interruptNote(CHAT);
    late.resolve(ANSWER);
    await done;
    expect(messages()).toEqual([]);
    expect(activity()?.busy).toBe(false);
  });

  it('is too late once her reply is in the chat', async () => {
    const { done } = await noteBeingAnswered();
    reply!.resolve(ANSWER);
    await done;
    interruptNote(CHAT);
    expect(messages().map((m) => m.sender)).toEqual(['player', 'companion']);
    expect(calls.some((c) => c.command === 'cancel_chat_message')).toBe(false);
  });
});
