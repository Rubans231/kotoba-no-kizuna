import { describe, expect, it } from 'vitest';
import { daysToWrite, diaryOutdated, diaryPrompt, humanGap, lastTalkedAt, lifeBlock } from './life';
import { COMPANIONS } from '../data/companions';
import type { ChatMessage } from '../core/types/chat';

const persona = COMPANIONS.aoi_grammar;
const at = (iso: string) => new Date(iso);

describe('her life while you are away', () => {
  it('says gaps the way people do', () => {
    expect(humanGap(5 * 60_000)).toBe('a few minutes');
    expect(humanGap(3 * 3_600_000)).toBe('about 3 hours');
    expect(humanGap(3 * 86_400_000)).toBe('3 days');
    expect(humanGap(10 * 86_400_000)).toBe('over a week');
  });

  it('finds when you last talked to her, in any chat, before now', () => {
    const msg = (conversationId: string, createdAt: string) => ({ id: createdAt, conversationId, createdAt }) as ChatMessage;
    const conversations = { 'jp:i1': [msg('jp:i1', '2026-12-20T10:00:00Z'), msg('jp:i1', '2026-12-24T09:00:00Z')], 'bio:i1': [msg('bio:i1', '2026-12-21T10:00:00Z')], 'jp:i2': [msg('jp:i2', '2026-12-23T10:00:00Z')] };
    expect(lastTalkedAt(conversations, 'i1', '2026-12-24T09:00:00Z')?.toISOString()).toBe('2026-12-21T10:00:00.000Z');
    expect(lastTalkedAt(conversations, 'i3', '2026-12-24T09:00:00Z')).toBeNull();
  });

  it('tells her the gap and what she did meanwhile, only after a while', () => {
    const diary = [
      { day: '2026-12-20', text: 'Old news.', arc: 'Old arc.' },
      { day: '2026-12-22', text: 'I finally finished the poster.', arc: 'Preparing a calligraphy show.' },
    ];
    const long = lifeBlock(persona, at('2026-12-24T18:00:00'), at('2026-12-21T10:00:00'), diary);
    expect(long).toContain('3 days ago');
    expect(long).toContain('finished the poster');
    expect(long).not.toContain('Old news');
    expect(long).toContain('Preparing a calligraphy show');
    const short = lifeBlock(persona, at('2026-12-24T18:00:00'), at('2026-12-24T17:30:00'), diary);
    expect(short).not.toContain('ago');
    expect(lifeBlock(persona, at('2026-12-24T18:00:00'), null, [])).toContain('first time');
  });

  it('writes today, and the days missed since the last entry, three at most', () => {
    const today = at('2026-12-24T12:00:00');
    expect(daysToWrite([], today)).toEqual(['2026-12-24']);
    expect(daysToWrite(['2026-12-22'], today)).toEqual(['2026-12-23', '2026-12-24']);
    expect(daysToWrite(['2026-12-01'], today)).toEqual(['2026-12-22', '2026-12-23', '2026-12-24']);
    expect(daysToWrite(['2026-12-24'], today)).toEqual([]);
  });
});

describe('her diary', () => {
  it('in a language subject, in the language at the level, with its reading and meaning; her storyline in English', () => {
    const prompt = diaryPrompt(persona, '2026-12-26', [{ day: '2026-12-25', text: 'ケーキを焼いた。', meaning: 'I baked a cake.', language: 'ja', arc: 'She wants to open a bakery.' }], { language: 'ja', level: 'N4' });
    expect(prompt).toContain('"entry" is in Japanese');
    expect(prompt).toContain('level "N4"');
    expect(prompt).toContain('"entry_reading": the whole line in hiragana');
    expect(prompt).toContain('"arc" is in English');
    // What she wrote before is given in English.
    expect(prompt).toContain('2026-12-25: I baked a cake.');
    const english = diaryPrompt(persona, '2026-12-26', []);
    expect(english).not.toContain('entry_meaning');
  });

  it('writes today again when it is in another language than the one learned now', () => {
    expect(diaryOutdated({}, 'ja')).toBe(true);
    expect(diaryOutdated({ language: 'ja' }, 'ja')).toBe(false);
    expect(diaryOutdated({}, '')).toBe(false);
    expect(diaryOutdated(undefined, 'ja')).toBe(false);
  });
});
