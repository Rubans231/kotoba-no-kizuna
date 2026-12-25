/**
 * What the city says to the player, in the language being learned: a
 * passer-by's line, what a shop sign means, the drinks in a vending machine.
 * Real, everyday language, each with its meaning in English, so that walking
 * around teaches. Languages without their own lines fall back to English ones.
 */

export interface Phrase {
  /** As said or written, in the language. */
  say: string;
  /** Its reading, for a script that needs one (kana for Japanese). */
  reading?: string;
  meaning: string;
}

/** What passers-by say when spoken to. */
const LINES: Record<string, Phrase[]> = {
  ja: [
    { say: 'こんにちは！', reading: 'こんにちは', meaning: 'Hello!' },
    { say: 'いい天気ですね。', reading: 'いいてんきですね', meaning: 'Nice weather, isn’t it?' },
    { say: '駅はあっちですよ。', reading: 'えきはあっちですよ', meaning: 'The station is over there.' },
    { say: 'すみません、急いでいます！', reading: 'すみません、いそいでいます', meaning: 'Sorry, I’m in a hurry!' },
    { say: 'このラーメン屋、おいしいですよ。', reading: 'このラーメンや、おいしいですよ', meaning: 'This ramen shop is good, you know.' },
    { say: '観光ですか？', reading: 'かんこうですか', meaning: 'Are you sightseeing?' },
    { say: '日本語、上手ですね！', reading: 'にほんご、じょうずですね', meaning: 'Your Japanese is good!' },
    { say: 'また明日！', reading: 'またあした', meaning: 'See you tomorrow!' },
    { say: '道に迷いましたか？', reading: 'みちにまよいましたか', meaning: 'Are you lost?' },
    { say: 'ちょっと待ってください。', reading: 'ちょっとまってください', meaning: 'Wait a moment, please.' },
  ],
  es: [
    { say: '¡Hola! ¿Qué tal?', meaning: 'Hi! How are you?' },
    { say: 'Hace buen tiempo hoy.', meaning: 'The weather is nice today.' },
    { say: 'La estación está por allí.', meaning: 'The station is over there.' },
    { say: 'Perdón, tengo prisa.', meaning: 'Sorry, I’m in a hurry.' },
    { say: '¡Hasta luego!', meaning: 'See you later!' },
  ],
  fr: [
    { say: 'Bonjour ! Ça va ?', meaning: 'Hello! How are you?' },
    { say: 'Il fait beau aujourd’hui.', meaning: 'The weather is nice today.' },
    { say: 'La gare est par là.', meaning: 'The station is that way.' },
    { say: 'Pardon, je suis pressé.', meaning: 'Sorry, I’m in a hurry.' },
    { say: 'À demain !', meaning: 'See you tomorrow!' },
  ],
  de: [
    { say: 'Hallo! Wie geht’s?', meaning: 'Hi! How are you?' },
    { say: 'Schönes Wetter heute.', meaning: 'Nice weather today.' },
    { say: 'Der Bahnhof ist dort drüben.', meaning: 'The station is over there.' },
    { say: 'Entschuldigung, ich habe es eilig.', meaning: 'Sorry, I’m in a hurry.' },
    { say: 'Bis morgen!', meaning: 'See you tomorrow!' },
  ],
  ko: [
    { say: '안녕하세요!', meaning: 'Hello!' },
    { say: '날씨가 좋네요.', meaning: 'The weather is nice.' },
    { say: '역은 저쪽이에요.', meaning: 'The station is over there.' },
    { say: '죄송해요, 바빠요!', meaning: 'Sorry, I’m busy!' },
    { say: '내일 봐요!', meaning: 'See you tomorrow!' },
  ],
  zh: [
    { say: '你好！', reading: 'nǐ hǎo', meaning: 'Hello!' },
    { say: '今天天气很好。', reading: 'jīntiān tiānqì hěn hǎo', meaning: 'The weather is nice today.' },
    { say: '车站在那边。', reading: 'chēzhàn zài nàbiān', meaning: 'The station is over there.' },
    { say: '不好意思，我很忙！', reading: 'bù hǎoyìsi, wǒ hěn máng', meaning: 'Sorry, I’m busy!' },
    { say: '明天见！', reading: 'míngtiān jiàn', meaning: 'See you tomorrow!' },
  ],
};

const ENGLISH: Phrase[] = [
  { say: 'Nice day, isn’t it?', meaning: 'Small talk.' },
  { say: 'Sorry, I’m late for work!', meaning: 'They hurry on.' },
  { say: 'Have you tried the café on the corner?', meaning: 'A tip from a local.' },
  { say: 'Studying? Good luck!', meaning: 'Encouragement from a stranger.' },
  { say: 'The plaza is just down the road.', meaning: 'Directions.' },
];

/** What shop signs mean (the words of `signWords` in styles.ts). */
const SIGN_MEANINGS: Record<string, Record<string, Omit<Phrase, 'say'>>> = {
  ja: {
    ラーメン: { reading: 'らーめん', meaning: 'ramen (noodle soup)' },
    本屋: { reading: 'ほんや', meaning: 'bookshop' },
    喫茶店: { reading: 'きっさてん', meaning: 'café, coffee shop' },
    薬局: { reading: 'やっきょく', meaning: 'pharmacy' },
    花屋: { reading: 'はなや', meaning: 'florist' },
    寿司: { reading: 'すし', meaning: 'sushi' },
    駅: { reading: 'えき', meaning: 'station' },
    図書館: { reading: 'としょかん', meaning: 'library' },
    居酒屋: { reading: 'いざかや', meaning: 'izakaya (Japanese pub)' },
    映画館: { reading: 'えいがかん', meaning: 'cinema' },
    営業中: { reading: 'えいぎょうちゅう', meaning: 'open (for business)' },
    パン屋: { reading: 'ぱんや', meaning: 'bakery' },
  },
  zh: {
    书店: { reading: 'shūdiàn', meaning: 'bookshop' },
    茶馆: { reading: 'cháguǎn', meaning: 'teahouse' },
    药店: { reading: 'yàodiàn', meaning: 'pharmacy' },
    花店: { reading: 'huādiàn', meaning: 'florist' },
    面馆: { reading: 'miànguǎn', meaning: 'noodle shop' },
    地铁: { reading: 'dìtiě', meaning: 'subway' },
    图书馆: { reading: 'túshūguǎn', meaning: 'library' },
    电影院: { reading: 'diànyǐngyuàn', meaning: 'cinema' },
    营业中: { reading: 'yíngyè zhōng', meaning: 'open (for business)' },
    咖啡: { reading: 'kāfēi', meaning: 'coffee' },
  },
  ko: {
    서점: { meaning: 'bookshop' },
    카페: { meaning: 'café' },
    약국: { meaning: 'pharmacy' },
    꽃집: { meaning: 'florist' },
    분식: { meaning: 'snack bar (Korean street food)' },
    지하철: { meaning: 'subway' },
    도서관: { meaning: 'library' },
    영화관: { meaning: 'cinema' },
    영업중: { meaning: 'open (for business)' },
    빵집: { meaning: 'bakery' },
  },
  es: { LIBRERÍA: { meaning: 'bookshop' }, CAFÉ: { meaning: 'café' }, FARMACIA: { meaning: 'pharmacy' }, PANADERÍA: { meaning: 'bakery' }, MERCADO: { meaning: 'market' }, CINE: { meaning: 'cinema' }, FLORES: { meaning: 'flowers' }, ABIERTO: { meaning: 'open' } },
  fr: { LIBRAIRIE: { meaning: 'bookshop' }, CAFÉ: { meaning: 'café' }, PHARMACIE: { meaning: 'pharmacy' }, BOULANGERIE: { meaning: 'bakery' }, MARCHÉ: { meaning: 'market' }, CINÉMA: { meaning: 'cinema' }, FLEURS: { meaning: 'flowers' }, OUVERT: { meaning: 'open' } },
  de: { BUCHHANDLUNG: { meaning: 'bookshop' }, CAFÉ: { meaning: 'café' }, APOTHEKE: { meaning: 'pharmacy' }, BÄCKEREI: { meaning: 'bakery' }, MARKT: { meaning: 'market' }, KINO: { meaning: 'cinema' }, BLUMEN: { meaning: 'flowers' }, GEÖFFNET: { meaning: 'open' } },
};

/** What is in a vending machine. */
const DRINKS: Record<string, Phrase[]> = {
  ja: [
    { say: 'お茶', reading: 'おちゃ', meaning: 'green tea' },
    { say: 'コーヒー', reading: 'こーひー', meaning: 'coffee' },
    { say: '水', reading: 'みず', meaning: 'water' },
    { say: 'ジュース', reading: 'じゅーす', meaning: 'juice' },
  ],
  zh: [
    { say: '绿茶', reading: 'lǜchá', meaning: 'green tea' },
    { say: '咖啡', reading: 'kāfēi', meaning: 'coffee' },
    { say: '水', reading: 'shuǐ', meaning: 'water' },
    { say: '果汁', reading: 'guǒzhī', meaning: 'juice' },
  ],
  ko: [
    { say: '녹차', meaning: 'green tea' },
    { say: '커피', meaning: 'coffee' },
    { say: '물', meaning: 'water' },
    { say: '주스', meaning: 'juice' },
  ],
  es: [
    { say: 'Té verde', meaning: 'green tea' },
    { say: 'Café', meaning: 'coffee' },
    { say: 'Agua', meaning: 'water' },
    { say: 'Zumo', meaning: 'juice' },
  ],
  fr: [
    { say: 'Thé vert', meaning: 'green tea' },
    { say: 'Café', meaning: 'coffee' },
    { say: 'Eau', meaning: 'water' },
    { say: 'Jus', meaning: 'juice' },
  ],
  de: [
    { say: 'Grüner Tee', meaning: 'green tea' },
    { say: 'Kaffee', meaning: 'coffee' },
    { say: 'Wasser', meaning: 'water' },
    { say: 'Saft', meaning: 'juice' },
  ],
};
const DRINKS_EN: Phrase[] = [
  { say: 'Green tea', meaning: 'green tea' },
  { say: 'Coffee', meaning: 'coffee' },
  { say: 'Water', meaning: 'water' },
  { say: 'Juice', meaning: 'juice' },
];

/** What the passer-by `who` says: the same person says the same thing. Pure. */
export function walkerLine(language: string, who: number): Phrase {
  const lines = LINES[language] ?? ENGLISH;
  return lines[Math.abs(who) % lines.length];
}

/** What a sign says and means; just the word if its meaning isn't known. Pure. */
export function signPhrase(word: string, language: string): Phrase {
  const known = SIGN_MEANINGS[language]?.[word];
  return { say: word, reading: known?.reading, meaning: known?.meaning ?? (language ? 'a shop sign' : word.toLowerCase()) };
}

/** The drinks of a vending machine, in the language. Pure. */
export function drinks(language: string): Phrase[] {
  return DRINKS[language] ?? DRINKS_EN;
}
