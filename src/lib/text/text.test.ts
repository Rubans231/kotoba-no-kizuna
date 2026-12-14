import { describe, expect, it } from 'vitest';
import { chooseEntry } from '../dictionary';
import { furigana, sentenceAt, toWords } from './japanese';
import type { NativeToken } from './japanese';
import { plainMath } from './plainMath';
import { excerpt, rankPassages, splitPassages, terms } from './passages';

/** surface/part of speech/detail/base/reading, as IPADIC gives them. */
const tokens = (list: string): NativeToken[] =>
  list.split(' ').map((item) => {
    const [surface, feature, detail, base_form, reading] = item.split('/');
    return { surface, feature, detail, base_form, reading };
  });

describe('words', () => {
  it('keep their endings', () => {
    const text = '猫が魚を食べていました。';
    const words = toWords(text, tokens('猫/名詞/一般/猫/ネコ が/助詞/格助詞/が/ガ 魚/名詞/一般/魚/サカナ を/助詞/格助詞/を/ヲ 食べ/動詞/自立/食べる/タベ て/助詞/接続助詞/て/テ い/動詞/非自立/いる/イ まし/助動詞/*/ます/マシ た/助動詞/*/た/タ 。/記号/句点/。/。'));
    expect(words.map((w) => w.surface)).toEqual(['猫', 'が', '魚', 'を', '食べていました', '。']);
    expect(words[4]).toEqual({ start: 4, surface: '食べていました', kind: 'verb', base: '食べる', reading: 'たべていました' });
    expect(words.map((w) => w.kind)).toEqual(['noun', 'particle', 'noun', 'particle', 'verb', 'symbol']);
  });
  it('join suru verbs, but not です to a na-adjective', () => {
    expect(toWords('勉強する', tokens('勉強/名詞/サ変接続/勉強/ベンキョウ する/動詞/自立/する/スル'))).toMatchObject([{ surface: '勉強する', base: '勉強', kind: 'verb' }]);
    expect(toWords('静かです', tokens('静か/名詞/形容動詞語幹/静か/シズカ です/助動詞/*/です/デス')).map((w) => w.surface)).toEqual(['静か', 'です']);
  });
  it('have the right place in mixed text', () => {
    const words = toWords('Hi  猫 猫', tokens('Hi/名詞/一般/*/* 猫/名詞/一般/猫/ネコ 猫/名詞/一般/猫/ネコ'));
    expect(words.map((w) => [w.start, w.kind])).toEqual([[0, 'other'], [4, 'noun'], [6, 'noun']]);
  });
});

describe('dictionary entries', () => {
  const entry = (form: string, reading: string, wordClass: string) => ({ form, reading, wordClass, senses: [] });
  it('are chosen by reading and kind', () => {
    const kana = { start: 0, surface: 'は', base: 'は', reading: 'は', kind: 'particle' as const };
    expect(chooseEntry(kana, [entry('歯', 'は', 'noun'), entry('は', 'は', 'particle')])?.wordClass).toBe('particle');
    const today = { start: 0, surface: '今日', base: '今日', reading: 'きょう', kind: 'noun' as const };
    expect(chooseEntry(today, [entry('今日', 'こんにち', 'noun'), entry('今日', 'きょう', 'noun')])?.reading).toBe('きょう');
    expect(chooseEntry(today, [])).toBe(null);
  });
});

describe('furigana', () => {
  const show = (surface: string, reading: string) => furigana(surface, reading).map((p) => (p.ruby ? `${p.text}(${p.ruby})` : p.text)).join('');
  it('covers only the kanji', () => {
    expect(show('食べていました', 'たべていました')).toBe('食(た)べていました');
    expect(show('食べ物', 'たべもの')).toBe('食(た)べ物(もの)');
    expect(show('お茶', 'おちゃ')).toBe('お茶(ちゃ)');
    expect(show('日本語', 'にほんご')).toBe('日本語(にほんご)');
    expect(show('消しゴム', 'けしごむ')).toBe('消(け)しゴム');
    expect(show('時々', 'ときどき')).toBe('時々(ときどき)');
  });
  it('is left out where it adds nothing, and survives odd readings', () => {
    expect(show('ねこ', 'ねこ')).toBe('ねこ');
    expect(show('猫', '')).toBe('猫');
    expect(show('食べ', 'xyz')).toBe('食べ(xyz)');
  });
});

describe('sentences', () => {
  it('are found around a position', () => {
    const text = '猫です。 犬ですか？\nはい';
    const at = (i: number) => { const { start, end } = sentenceAt(text, i); return text.slice(start, end); };
    expect([at(0), at(3), at(5), at(text.length - 1)]).toEqual(['猫です。', '猫です。', '犬ですか？', 'はい']);
  });
});

describe('formulas', () => {
  it('are made readable', () => {
    expect(plainMath('a $\\rightarrow$ b')).toBe('a → b');
    expect(plainMath('$\\frac{a}{b} \\leq \\pi^{2}$')).toBe('(a)/(b) ≤ π^(2)');
    expect(plainMath('$$n_1 \\sin \\theta_1$$')).toBe('n_1 \\sin θ_1'.replace('\\sin', 'sin'));
    expect(plainMath('It costs $5 or $6, **really**')).toBe('It costs $5 or $6, really');
  });
});

describe('passages', () => {
  it('are split without losing text', () => {
    const text = `${'One sentence here. '.repeat(200)}\nLast line`;
    const parts = splitPassages(text, 300);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(300);
    expect(parts.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    expect(splitPassages('x'.repeat(1000), 300).join('')).toHaveLength(1000);
  });
  it('are ranked by what they share with the question', () => {
    const passages = ['Lenses bend light by refraction.', 'Mirrors reflect light.', 'Cats sleep a lot.', '光の屈折について'].map((text, source) => ({ source, text }));
    expect(rankPassages(passages, 'How does a lens refract light?', 2).map((p) => p.source)[0]).toBe(0);
    expect(rankPassages(passages, '屈折とは何ですか', 2).map((p) => p.source)).toEqual([3]);
    expect(rankPassages(passages, 'quantum', 3)).toEqual([]);
    expect(terms('The cats and 猫')).toEqual(['cats', '猫']);
    expect(new Set(terms('greeting greetings greeted'))).toEqual(new Set(['greet']));
  });
  it('make an excerpt that fits and keeps the order', () => {
    const text = [`Intro ${'a '.repeat(400)}`, `Refraction bends light. ${'b '.repeat(300)}`, `End ${'c '.repeat(400)}`].join('\n');
    const short = excerpt(text, 'refraction', 900);
    expect(short).toContain('Refraction bends light');
    expect(short.length).toBeLessThanOrEqual(900);
    expect(excerpt('short', 'x', 100)).toBe('short');
  });
});
