import { describe, expect, it } from 'vitest';
import { asSaid, inLanguage, inTheLanguage, levelRule, mostlyInLanguage, readingFor, saidRules, saidShape, slippedIntoEnglish, toSaid } from './immersion';

describe('immersion', () => {
  it('tells a reply that slipped into English, where the script can be checked', () => {
    expect(slippedIntoEnglish('Hello! Shall we study?', 'ja')).toBe(true);
    expect(slippedIntoEnglish('こんにちは！Let’s study.', 'ja')).toBe(false);
    expect(slippedIntoEnglish('你好！', 'zh')).toBe(false);
    expect(slippedIntoEnglish('Hi there', 'ko')).toBe(true);
    // Only punctuation or a number: nothing to tell.
    expect(slippedIntoEnglish('…!', 'ja')).toBe(false);
    // Spanish and the others share the Latin script with English: it can't be told.
    expect(slippedIntoEnglish('Hello', 'es')).toBe(false);
    expect(slippedIntoEnglish('Hello', '')).toBe(false);
    expect(inLanguage('Привет', 'ru')).toBe(true);
    // A word of it in an English sentence isn't it; a name in Latin letters in a line of it is fine.
    expect(inLanguage('Today, we shall explore the art of the お辞儀.', 'ja')).toBe(false);
    expect(inLanguage('新しいiPhoneを買いました。', 'ja')).toBe(true);
    expect(inLanguage('Did you know that this is the best thing to have with coffee?', 'es')).toBe(false);
    expect(inLanguage('¿Sabías que es lo mejor para tomar con café?', 'es')).toBe(true);
  });

  it('says how many lines may slip', () => {
    expect(mostlyInLanguage(['ねえ', 'うん', 'そう', 'Hi'], 'ja')).toBe(true);
    expect(mostlyInLanguage(['ねえ', 'Hi', 'Yo'], 'ja')).toBe(false);
    expect(mostlyInLanguage(['Hi'], '')).toBe(true);
  });

  it('asks for the language at the level, with its reading and the meaning in English', () => {
    expect(levelRule('ja', 'N5')).toContain('Everything she says is in Japanese, in its own script (never romaji), never in English, for a learner at level "N5"');
    expect(levelRule('ja', 'N5')).toContain('very short and simple');
    expect(levelRule('es', 'B2')).not.toContain('very short');
    expect(levelRule('fr', '')).toContain('level "beginner"');
    const rules = saidRules('zh', 'HSK 2');
    expect(rules).toContain('"reading": the whole line in pinyin');
    expect(rules).toContain('"meaning": what it means, in natural English');
    expect(saidRules('de', 'A1')).not.toContain('"reading"');
    expect(saidRules('', 'A1')).toBe('');
    expect(saidShape('ja')).toBe('{"say": "in Japanese", "reading": "...", "meaning": "in English"}');
    expect(saidShape('')).toBe('"..."');
    expect(inTheLanguage('ja')).toContain('Say it again in Japanese');
  });

  it('reads a line as the model wrote it', () => {
    expect(toSaid({ say: ' 「いいね！」 ', reading: 'いいね！', meaning: 'Nice!' }, 'ja')).toEqual({ say: 'いいね！', meaning: 'Nice!' });
    expect(toSaid({ say: '元気？', reading: 'げんき？', meaning: 'You okay?' }, 'ja')).toEqual({ say: '元気？', reading: 'げんき？', meaning: 'You okay?' });
    // A reading with kanji in it isn't one.
    expect(toSaid({ say: '元気？', reading: '元気？', meaning: 'You okay?' }, 'ja')).toEqual({ say: '元気？', meaning: 'You okay?' });
    // Not in the language: none.
    expect(toSaid({ say: 'You okay?', meaning: 'You okay?' }, 'ja')).toBeNull();
    // A plain string, or for English the line alone.
    expect(toSaid('¡Hola!', 'es')).toEqual({ say: '¡Hola!' });
    expect(toSaid({ say: 'Hi', reading: 'x', meaning: 'y' }, '')).toEqual({ say: 'Hi' });
    expect(toSaid({ text: '你好', reading: 'Nǐ hǎo', english: 'Hello' }, 'zh')).toEqual({ say: '你好', reading: 'Nǐ hǎo', meaning: 'Hello' });
    expect(toSaid('', 'ja')).toBeNull();
    // Quotes inside the line stay.
    expect(toSaid('「猫」は cat。', 'ja')).toEqual({ say: '「猫」は cat。' });
  });

  it('keeps a reading only for Japanese and Chinese, and only in kana for Japanese', () => {
    expect(readingFor('ねこ', '猫', 'ja')).toBe('ねこ');
    expect(readingFor('猫', '猫', 'ja')).toBe('');
    expect(readingFor('māo', '猫', 'zh')).toBe('māo');
    expect(readingFor('ola', 'hola', 'es')).toBe('');
  });

  it('reads lines saved before they had a reading and meaning', () => {
    expect(asSaid('Hi!')).toEqual({ say: 'Hi!' });
    expect(asSaid({ say: 'やあ', meaning: 'Hey' })).toEqual({ say: 'やあ', meaning: 'Hey' });
    expect(asSaid('')).toBeNull();
    expect(asSaid(3)).toBeNull();
  });
});
