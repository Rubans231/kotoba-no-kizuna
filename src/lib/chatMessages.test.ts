import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../core/types/chat';
import { textForModel } from './chatMessages';

const message = (details: ChatMessage['details']): ChatMessage => ({
  id: '1',
  conversationId: 'c',
  sender: 'player',
  text: 'How do you say library? Tolosho kan?',
  translation: '',
  details,
  createdAt: '',
});

describe('textForModel', () => {
  it('passes typed text on as it is', () => {
    expect(textForModel(message({}))).toBe('How do you say library? Tolosho kan?');
  });
  it('says when speech recognition wrote it, after what it replies to', () => {
    const lines = textForModel(message({ spoken: true, quote: { messageId: '0', text: '図書館' } })).split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('図書館');
    expect(lines[1]).toMatch(/speech recognition/);
    expect(lines[2]).toBe('How do you say library? Tolosho kan?');
  });
});
