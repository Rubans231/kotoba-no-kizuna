import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../core/types/chat';
import { chatTitle, earlierTalk, isHeadmasterChat, summarizeChats } from './headmasterChats';

const message = (conversationId: string, sender: 'player' | 'companion', text: string, at: string): ChatMessage => ({
  id: `${conversationId}${at}${text}`,
  conversationId,
  sender,
  text,
  translation: '',
  details: {},
  createdAt: at,
});

const conversations = {
  headmaster: [message('headmaster', 'player', 'I want to learn Spanish for travel, no grammar tables please', '2026-12-01T10:00:00Z'), message('headmaster', 'companion', 'Splendid.', '2026-12-01T10:01:00Z')],
  'headmaster:abc': [message('headmaster:abc', 'player', 'Help me plan statistics for my exam in March', '2026-12-10T10:00:00Z')],
  'headmaster:empty': [],
  'subject_x:inst': [message('subject_x:inst', 'player', 'not the headmaster', '2026-12-12T10:00:00Z')],
};

describe('isHeadmasterChat', () => {
  it('knows the first chat and the later ones, and nothing else', () => {
    expect(isHeadmasterChat('headmaster')).toBe(true);
    expect(isHeadmasterChat('headmaster:abc')).toBe(true);
    expect(isHeadmasterChat('headmasterx')).toBe(false);
    expect(isHeadmasterChat('subject_x:inst')).toBe(false);
  });
});

describe('summarizeChats', () => {
  it('lists the chats with something in them, the latest first', () => {
    const list = summarizeChats(conversations, {});
    expect(list.map((c) => c.id)).toEqual(['headmaster:abc', 'headmaster']);
    expect(list[1]).toMatchObject({ messages: 2, startedAt: '2026-12-01T10:00:00Z' });
  });
  it('uses the name the player gave', () => {
    expect(summarizeChats(conversations, { headmaster: 'Spanish trip' }).at(-1)?.title).toBe('Spanish trip');
  });
});

describe('chatTitle', () => {
  it('is what was first said, short', () => {
    expect(chatTitle(conversations.headmaster)).toMatch(/^I want to learn Spanish for travel/);
    expect(chatTitle([message('h', 'player', 'x'.repeat(200), '2026-12-01T10:00:00Z')]).length).toBeLessThanOrEqual(52);
    expect(chatTitle([])).toBe('New chat');
  });
});

describe('earlierTalk', () => {
  it('quotes the learner from the other chats, not the current one', () => {
    const talk = earlierTalk(conversations, {}, 'headmaster:abc', 2000);
    expect(talk).toContain('no grammar tables please');
    expect(talk).not.toContain('statistics');
    expect(talk).not.toContain('Splendid');
  });
  it('stays within its size', () => {
    expect(earlierTalk(conversations, {}, 'headmaster:new', 50)).toBe('');
    expect(earlierTalk(conversations, {}, 'headmaster:new', 5000).split('\n')).toHaveLength(2);
  });
});
