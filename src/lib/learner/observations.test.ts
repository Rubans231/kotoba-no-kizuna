import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../core/types/chat';
import { observe } from './observations';

const at = (minutesAgo: number) => new Date(Date.parse('2026-12-15T12:00:00Z') - minutesAgo * 60_000).toISOString();
const message = (sender: ChatMessage['sender'], text: string, minutesAgo: number, words = 0): ChatMessage => ({
  id: text, conversationId: 'c', sender, text, translation: '', createdAt: at(minutesAgo),
  details: sender === 'companion' ? { vocab: Array.from({ length: words }, () => ({ word: 'w', reading: '', meaning: '', nuance: '', mnemonic: '', related_words: [] })) } : {},
});
const who = { subjectId: 's', characterId: 'rin' };
const now = new Date('2026-12-15T12:00:00Z');

describe('observe', () => {
  it('keeps the state and the answer, with what the player reacted to', () => {
    const chat = [message('player', 'hi', 200), message('player', 'start', 25), message('companion', 'x'.repeat(320), 20, 2), message('player', 'ねこ!', 0)];
    const seen = observe(chat, { player_state: 'engaged', answer_check: 'correct' }, who, now);
    expect(seen.map((o) => [o.kind, o.value])).toEqual([['state', 'engaged'], ['answer', 'correct']]);
    expect(seen[0].context).toEqual({ replyChars: 320, replyWords: 2, sessionMinutes: 25 });
  });

  it('keeps unclear, which counts too, and drops what the model may not say', () => {
    const chat = [message('companion', 'hello', 5), message('player', 'ok', 0)];
    expect(observe(chat, { player_state: 'unclear', answer_check: 'none' }, who, now).map((o) => o.value)).toEqual(['unclear']);
    expect(observe(chat, { player_state: 'ecstatic', answer_check: 'maybe' }, who, now)).toEqual([]);
    expect(observe([message('companion', 'hello', 0)], { player_state: 'engaged', answer_check: 'none' }, who, now)).toEqual([]);
  });
});
