import { describe, expect, it } from 'vitest';
import type { StudyCard } from '../core/types/study';
import { cardToRecall, greetingWithRecall, studiedHardestFirst } from './homeLine';
import { buddyLines, greetingFor, saidOf } from '../data/buddyLines';

const card = (front: string, extra: Partial<StudyCard> = {}): StudyCard =>
  ({ id: front, deckId: 'd', characterId: null, state: 'review', due: '', stability: 10, difficulty: 5, scheduledDays: 1, step: 0, reps: 3, lapses: 0, lastReview: '2026-12-01', suspended: false, buriedUntil: null, createdAt: '', updatedAt: '', front, reading: '', back: '', notes: '', mnemonic: '', tags: [], ...extra }) as StudyCard;

describe('home greeting', () => {
  it('only uses cards that were studied, hardest first', () => {
    const cards = [card('新'), card('猫', { state: 'new' }), card('犬', { lapses: 3 }), card('鳥', { stability: 2 }), card('停', { suspended: true })];
    expect(studiedHardestFirst(cards).map((c) => c.front)).toEqual(['犬', '鳥', '新']);
  });
  it('picks one of the hardest few, steadily', () => {
    const cards = Array.from({ length: 9 }, (_, i) => card(`語${i}`, { lapses: 9 - i }));
    expect(cardToRecall(cards, 0)?.front).toBe('語0');
    expect(cardToRecall(cards, 0.99)?.front).toBe('語4');
    expect(cardToRecall([card('x', { state: 'new' })], 0.5)).toBeNull();
  });
  const english = (w: string) => `Do you remember "${w}"?`;
  it('adds the question in the language of the subject, with its reading and meaning', () => {
    const g = { say: '今日も来たね。', reading: 'きょうもきたね。', en: 'You came today too.' };
    expect(greetingWithRecall(g, card('猫', { reading: 'ねこ' }), 'ja', english)).toEqual({
      say: '今日も来たね。 「猫」、覚えてる？',
      reading: 'きょうもきたね。 「ねこ」、おぼえてる？',
      en: 'You came today too. Do you remember "猫"?',
    });
    // Without a reading of the card, no reading with kanji in it.
    expect(greetingWithRecall(g, card('猫'), 'ja', english).reading).toBeUndefined();
    const hola = { say: '¡Hola!', en: 'Hello!' };
    expect(greetingWithRecall(hola, card('gato'), 'es', english)).toEqual({ say: '¡Hola! ¿Te acuerdas de «gato»?', en: 'Hello! Do you remember "gato"?' });
    expect(greetingWithRecall(g, null, 'ja', english)).toBe(g);
  });
  it('in English for a subject that is not a language', () => {
    const g = { say: 'Hello!', en: 'Hello!' };
    expect(greetingWithRecall(g, card('mitosis'), '', english)).toEqual({ say: 'Hello! Do you remember "mitosis"?', en: 'Hello! Do you remember "mitosis"?' });
  });
});

describe("the companion's own lines", () => {
  it('are in the language of the subject: hers in Japanese, anyone\'s in the others, else English', () => {
    expect(greetingFor(buddyLines('aoi_grammar', 'ja'), 8)).toMatchObject({ say: 'おはようございます。お茶をどうぞ。', reading: 'おはようございます。おちゃをどうぞ。' });
    expect(greetingFor(buddyLines('aoi_grammar', 'zh'), 8)).toMatchObject({ say: '早上好！', reading: 'Zǎoshang hǎo!' });
    expect(greetingFor(buddyLines('aoi_grammar', 'es'), 8).say).toBe('¡Buenos días!');
    const history = greetingFor(buddyLines('aoi_grammar', ''), 8);
    expect(history).toEqual({ say: 'Good morning. Have some tea.', en: 'Good morning. Have some tea.' });
    // In English, nothing under it.
    expect(saidOf(history)).toEqual({ say: 'Good morning. Have some tea.' });
    expect(greetingFor(buddyLines('aoi_grammar', 'it'), 8).say).toBe('Good morning. Have some tea.');
  });
  it('have a reading in kana only, for every line with kanji', () => {
    const all = ['aoi_grammar', 'rin_slang', 'sora_news', 'yui_kanji', 'nobody'].flatMap((id) => {
      const lines = buddyLines(id, 'ja');
      return [lines.morning, lines.afternoon, lines.evening, lines.night, ...lines.done, lines.rest, lines.free];
    });
    for (const line of all) {
      if (/\p{Script=Han}/u.test(line.say)) expect(line.reading, line.say).toBeTruthy();
      if (line.reading) expect(line.reading, line.say).not.toMatch(/\p{Script=Han}/u);
    }
  });
});
