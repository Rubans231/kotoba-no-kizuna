import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../core/types/chat';
import { DEFAULT_COLLECTION, copyValue, earlierChatsWith, isChatWith, saleValue, skillEffects, skillPoints, skillsAfterSale, skillStatus, skillById, summarizeCompanionChats } from './collection';
import type { CollectionState } from './collection';

const state = (patch: Partial<CollectionState>): CollectionState => ({ ...DEFAULT_COLLECTION, ...patch });
const message = (id: string, conversationId: string, sender: 'player' | 'companion', text: string, at: string): ChatMessage =>
  ({ id, conversationId, sender, text, translation: '', details: {}, createdAt: at }) as ChatMessage;

describe('selling', () => {
  it('pays more for each spare copy', () => {
    expect(copyValue(5, 1)).toBe(400);
    expect(copyValue(5, 2)).toBe(500);
    expect(copyValue(5, 9)).toBe(800);
  });
  it('sums one sale after another', () => {
    expect(saleValue(4, 3, 3)).toBe(copyValue(4, 3) + copyValue(4, 2) + copyValue(4, 1));
    expect(saleValue(4, 3, 1)).toBe(copyValue(4, 3));
  });
  it('counts skills that raise the price', () => {
    expect(copyValue(3, 1, 0.2)).toBe(48);
  });
});

describe('skill tree', () => {
  it('gives a point for every copy after the first', () => {
    expect(skillPoints(state({}), 'a')).toBe(0);
    expect(skillPoints(state({ copies: { a: 3 } }), 'a')).toBe(2);
    expect(skillPoints(state({ copies: { a: 3 }, skills: { a: ['warm'] } }), 'a')).toBe(1);
  });
  it('locks skills until what they need is bought', () => {
    const s = state({ copies: { a: 5 } });
    expect(skillStatus(s, 'a', skillById('patient')!)).toBe('locked');
    expect(skillStatus(s, 'a', skillById('warm')!)).toBe('available');
    expect(skillStatus(state({ copies: { a: 2 } }), 'a', skillById('devoted')!)).toBe('locked');
  });
  it('takes the last skills back when copies are sold', () => {
    const s = state({ copies: { a: 4 }, skills: { a: ['warm', 'patient'] } });
    expect(skillsAfterSale(s, 'a', 4)).toEqual(['warm', 'patient']);
    expect(skillsAfterSale(s, 'a', 3)).toEqual(['warm']);
    expect(skillsAfterSale(s, 'a', 1)).toEqual([]);
  });
  it('adds up effects', () => {
    const e = skillEffects(state({ skills: { a: ['warm', 'devoted'] } }), 'a');
    expect(e.bondXp).toBeCloseTo(0.4);
    expect(e.sellBonus).toBeCloseTo(0.2);
  });
});

describe('chats', () => {
  const conversations = {
    's1:inst_a': [message('1', 's1:inst_a', 'player', 'Hello there', '2026-01-01T10:00:00Z')],
    's1:inst_a:x': [message('2', 's1:inst_a:x', 'player', 'Another day', '2026-01-02T10:00:00Z')],
    's1:inst_b': [message('3', 's1:inst_b', 'player', 'Not hers', '2026-01-03T10:00:00Z')],
    's2:inst_a': [message('4', 's2:inst_a', 'player', 'Other subject', '2026-01-04T10:00:00Z')],
  };
  it('recognises chats with a companion', () => {
    expect(isChatWith('s1:inst_a:x', 'inst_a')).toBe(true);
    expect(isChatWith('s1:inst_b', 'inst_a')).toBe(false);
  });
  it('lists her chats for one subject, latest first', () => {
    expect(summarizeCompanionChats(conversations, 's1', 'inst_a', {}).map((c) => c.id)).toEqual(['s1:inst_a:x', 's1:inst_a']);
  });
  it('carries what was said in the others into a new chat', () => {
    const text = earlierChatsWith(conversations, 's1', 'inst_a', 's1:inst_a:x', 1000);
    expect(text).toContain('Hello there');
    expect(text).not.toContain('Another day');
  });
});
