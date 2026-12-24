import { describe, expect, it } from 'vitest';
import { LESSON_PACE, NATURAL_PACE, STEADY_VOICE, directions, splitForSpeech, spokenLanguage, withoutDecoration } from './speech';

describe('directions', () => {
  it('speaks at a natural pace outside a language lesson, also when the moment asks for slow', () => {
    expect(directions('Warm and calm.', 'gentle and slow, reassuring', '')).toBe(`Warm and calm. reassuring ${NATURAL_PACE} ${STEADY_VOICE}`);
    expect(directions('Warm and calm.', 'slowly', '')).toBe(`Warm and calm. ${NATURAL_PACE} ${STEADY_VOICE}`);
  });
  it('is slower and clear in a language lesson, keeping the moment as it is', () => {
    expect(directions('Cheeky.', 'gentle and slow', 'ja')).toBe(`Cheeky. gentle and slow ${LESSON_PACE} ${STEADY_VOICE}`);
    expect(directions('', '', 'ja')).toBe(`${LESSON_PACE} ${STEADY_VOICE}`);
  });
});

describe('spokenLanguage', () => {
  it('goes by the script first', () => {
    expect(spokenLanguage('猫はかわいい', 'ja')).toBe('ja');
    expect(spokenLanguage('漢字', 'ja')).toBe('ja');
    expect(spokenLanguage('汉字', 'zh')).toBe('zh');
    expect(spokenLanguage('That means cat.', 'ja')).toBe('en');
    expect(spokenLanguage('사랑', '')).toBe('ko');
  });
  it('leaves languages in Latin script to the model, and reads other subjects in English', () => {
    expect(spokenLanguage('Hola, ¿qué tal?', 'es')).toBe('auto');
    expect(spokenLanguage('Bayes wrote this down.', '')).toBe('en');
  });
});

describe('withoutDecoration', () => {
  it('keeps the words and drops the rest', () => {
    expect(withoutDecoration('*waves* やっほー！😆✨ **大事**だよ（笑）♪')).toBe('やっほー！ 大事だよ');
    expect(withoutDecoration('See https://example.com/a for 3 cats')).toBe('See for 3 cats');
  });
});

describe('splitForSpeech', () => {
  it('speaks the first sentence alone and joins the rest', () => {
    expect(splitForSpeech('おはよう！今日は何を勉強する？漢字がいいかな。')).toEqual(['おはよう！', '今日は何を勉強する？漢字がいいかな。']);
    expect(splitForSpeech('Good. Pi is 3.14 here. Next?')).toEqual(['Good.', 'Pi is 3.14 here. Next?']);
  });
  it('keeps closing quotes and runs of marks with their sentence', () => {
    expect(splitForSpeech('「行くよ！」って言った。え？！本当…？')).toEqual(['「行くよ！」', 'って言った。え？！本当…？']);
  });
  it('limits the length of a part and skips what has no words', () => {
    const parts = splitForSpeech(`はい。${'これは長い文です。'.repeat(60)}`);
    expect(parts.every((part) => part.length <= 160)).toBe(true);
    expect(parts.join('')).toHaveLength(3 + 60 * 9);
    expect(splitForSpeech('✨ … ！')).toEqual([]);
  });
});

describe('parts grow gradually', () => {
  const sentence = 'これは少し長い文です、よく聞いてくださいね。';
  it('keeps the second part short, so it is ready while the first plays', () => {
    const parts = splitForSpeech(`はい。${sentence.repeat(6)}`);
    expect(parts[0]).toBe('はい。');
    expect(parts[1].length).toBeLessThanOrEqual(50);
  });
  it('lets no part be much longer than the one before it', () => {
    const parts = splitForSpeech(sentence.repeat(12));
    for (let i = 2; i < parts.length; i++) expect(parts[i].length).toBeLessThanOrEqual(Math.max(50, parts[i - 1].length * 1.5) + sentence.length);
    expect(parts.join('')).toHaveLength(sentence.length * 12);
  });
});
