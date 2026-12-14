/** A token from the backend's tokenizer (IPADIC). */
export interface NativeToken {
  surface: string;
  /** Part of speech, e.g. 動詞. */
  feature: string;
  detail: string;
  /** In katakana. */
  reading: string | null;
  base_form: string | null;
}

export type WordKind = 'noun' | 'verb' | 'adjective' | 'adverb' | 'particle' | 'other' | 'symbol';

/** A word as a learner sees it: 食べています is one, not four. */
export interface Word {
  start: number;
  surface: string;
  kind: WordKind;
  /** The form to look up. */
  base: string;
  /** In hiragana; empty when unknown. */
  reading: string;
}

export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

const hasJapanese = (text: string) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);

function kindOf({ feature, detail, surface }: NativeToken): WordKind {
  if (!hasJapanese(surface)) return /[\p{L}\p{N}]/u.test(surface) ? 'other' : 'symbol';
  switch (feature) {
    case '名詞':
      return detail === '形容動詞語幹' ? 'adjective' : 'noun';
    case '動詞':
      return 'verb';
    case '形容詞':
    case '連体詞':
      return 'adjective';
    case '副詞':
      return 'adverb';
    case '助詞':
      return 'particle';
    case '記号':
      return 'symbol';
    default:
      return 'other';
  }
}

/** Whether a token is an ending of the verb or adjective before it. */
function continues(token: NativeToken, previous: NativeToken, word: Word): boolean {
  if (word.kind !== 'verb' && word.kind !== 'adjective') return false;
  // な-adjectives and nouns: 静か + です are two words.
  if (previous.feature === '名詞') return false;
  if (token.feature === '助動詞') return !['です', 'だ', 'でしょ', 'だろ', 'じゃ'].includes(token.surface);
  if (token.feature === '動詞') return token.detail === '接尾' || token.detail === '非自立';
  if (token.feature === '形容詞') return token.detail === '非自立';
  // て, で, ば, ちゃ after a verb, but not から, けど, ので.
  return token.feature === '助詞' && token.detail === '接続助詞' && ['て', 'で', 'ば', 'ちゃ', 'じゃ', 'たり', 'だり'].includes(token.surface);
}

/** Joins the tokenizer's pieces into words, with their place in the text. */
export function toWords(text: string, tokens: NativeToken[]): Word[] {
  const words: Word[] = [];
  let position = 0;
  let previous: NativeToken | null = null;
  for (const token of tokens) {
    // The tokenizer drops white space.
    const start = text.indexOf(token.surface, position);
    if (start < 0) continue;
    const gap = start > position;
    const reading = token.reading && token.reading !== '*' ? toHiragana(token.reading) : hasJapanese(token.surface) ? toHiragana(token.surface) : '';
    const last = words[words.length - 1];
    if (last && previous && !gap && continues(token, previous, last)) {
      last.surface += token.surface;
      last.reading += reading;
    } else if (last && previous && !gap && previous.detail === 'サ変接続' && token.feature === '動詞' && token.base_form === 'する') {
      // 勉強 + する is the verb 勉強する, looked up as 勉強.
      last.surface += token.surface;
      last.reading += reading;
      last.kind = 'verb';
    } else {
      const base = token.base_form && token.base_form !== '*' ? token.base_form : token.surface;
      words.push({ start, surface: token.surface, kind: kindOf(token), base, reading });
    }
    previous = token;
    position = start + token.surface.length;
  }
  return words;
}

export interface RubyPart {
  text: string;
  /** Empty where no furigana is needed. */
  ruby: string;
}

/** Puts the reading over the kanji only: 食べ物 is 食(た) べ 物(もの). */
export function furigana(surface: string, reading: string): RubyPart[] {
  const plain = [{ text: surface, ruby: '' }];
  if (!reading || !/[\p{Script=Han}々〆ヶ]/u.test(surface)) return plain;
  const parts = surface.match(/[\p{Script=Han}々〆ヶ]+|[^\p{Script=Han}々〆ヶ]+/gu) ?? [];
  const isKanji = (part: string) => /[\p{Script=Han}々〆ヶ]/u.test(part[0]);
  const escape = (part: string) => toHiragana(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${parts.map((part) => (isKanji(part) ? '(.+?)' : escape(part))).join('')}$`, 'u');
  const match = toHiragana(reading).match(pattern);
  // An unusual reading still goes over the whole word.
  if (!match) return [{ text: surface, ruby: reading }];
  let group = 0;
  return parts.map((part) => ({ text: part, ruby: isKanji(part) ? match[++group] : '' }));
}

/** The sentence around a position, as offsets. */
export function sentenceAt(text: string, position: number): { start: number; end: number } {
  for (const match of text.matchAll(/[^。！？!?\n]+[。！？!?]*["」』)]*|[。！？!?\n]+/g)) {
    const end = match.index + match[0].length;
    if (position < end) {
      const start = match.index + (match[0].length - match[0].trimStart().length);
      return { start, end: start + text.slice(start, end).trimEnd().length };
    }
  }
  return { start: 0, end: text.length };
}
