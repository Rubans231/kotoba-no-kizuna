import { describe, expect, it } from 'vitest';
import { MAX_NUDGES, isQuestion, nextNudge, nudgesSince, silenceMs, welcomeBack } from './autoTalk';
import type { ChatMessage } from '../core/types/chat';

const msg = (sender: 'player' | 'companion', text: string, hidden = false) => ({ id: text, conversationId: 'c', sender, text, translation: '', details: hidden ? { hidden } : {}, createdAt: '' }) as ChatMessage;

describe('auto conversation', () => {
  it('knows a question, in English and Japanese', () => {
    expect(isQuestion('So, which one is the liver?')).toBe(true);
    expect(isQuestion('これは何ですか？')).toBe(true);
    expect(isQuestion('Right? The heart pumps blood.')).toBe(false);
    expect(isQuestion('Let us begin.')).toBe(false);
  });

  it('chases an unanswered question: asks again, checks they really won\'t answer, lets it go, then waits', () => {
    const chat = [msg('player', 'hi'), msg('companion', 'What is the heart for?')];
    const first = nextNudge(chat)!;
    expect(first).toMatchObject({ kind: 'chase', level: 1 });
    const after = (n: number) => [...chat, ...Array.from({ length: n }, (_, i) => [msg('player', `[nudge ${i}]`, true), msg('companion', 'Well? What is it for?')]).flat()];
    expect(nextNudge(after(1))).toMatchObject({ kind: 'chase', level: 2 });
    expect(nextNudge(after(1))!.text).toContain('really don\'t want to answer');
    expect(nextNudge(after(2))!.text).toContain('Let the question go');
    expect(nextNudge(after(MAX_NUDGES))).toBeNull();
    expect(nudgesSince(after(2))).toBe(2);
  });

  it('goes on alone after a statement, a few times, and counts again once the player speaks', () => {
    expect(nextNudge([msg('companion', 'The heart pumps blood.')])).toMatchObject({ kind: 'go-on' });
    const spoke = [msg('player', '[quiet]', true), msg('companion', 'x.'), msg('player', 'ok!'), msg('companion', 'Good.')];
    expect(nudgesSince(spoke)).toBe(0);
    expect(nextNudge([msg('player', 'hello')])).toBeNull();
  });

  it('waits longer each time she chases, and longer for a long line', () => {
    const q = nextNudge([msg('companion', 'Why?')])!;
    expect(silenceMs('Why?', { ...q, level: 3 })).toBeGreaterThan(silenceMs('Why?', q));
    expect(silenceMs('x'.repeat(200), q)).toBeGreaterThan(silenceMs('x', q));
  });

  it('greets after a long time away only', () => {
    const now = new Date('2026-12-24T18:00:00Z');
    expect(welcomeBack('2026-12-24T17:00:00Z', now)).toBeNull();
    expect(welcomeBack('2026-12-22T10:00:00Z', now)).toContain('2 days');
    expect(welcomeBack(undefined, now)).toBeNull();
  });
});
