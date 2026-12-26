import type { Said } from '../lib/immersion';

/**
 * What the companion says around studying. Written by hand, so it works
 * without the model server. In the language of the subject: each character's
 * own lines in Japanese, anyone's in the other languages that have some,
 * and in English for a subject that isn't a language (or a language without
 * lines here).
 */
export interface BuddyLine {
  /** As said, in the language of the subject. */
  say: string;
  /** How it is read, when it has kanji (Japanese) or is Chinese (pinyin). */
  reading?: string;
  /** What it means, in English. */
  en: string;
}

export interface BuddyLines {
  morning: BuddyLine;
  afternoon: BuddyLine;
  evening: BuddyLine;
  night: BuddyLine;
  /** After a session. */
  done: BuddyLine[];
  /** During a break. */
  rest: BuddyLine;
  /** When nothing is left for today. */
  free: BuddyLine;
}

const DEFAULT_LINES: BuddyLines = {
  morning: { say: 'おはよう！', en: 'Good morning!' },
  afternoon: { say: 'こんにちは！', en: 'Hello!' },
  evening: { say: 'こんばんは！', en: 'Good evening!' },
  night: { say: 'まだ起きてるの？', reading: 'まだおきてるの？', en: 'Still awake?' },
  done: [{ say: 'お疲れさま！', reading: 'おつかれさま！', en: 'Well done!' }],
  rest: { say: 'ちょっと休もう。', reading: 'ちょっとやすもう。', en: "Let's rest a little." },
  free: { say: '今日の分は終わったよ！', reading: 'きょうのぶんはおわったよ！', en: "That's all for today!" },
};

const LINES: Record<string, BuddyLines> = {
  aoi_grammar: {
    morning: { say: 'おはようございます。お茶をどうぞ。', reading: 'おはようございます。おちゃをどうぞ。', en: 'Good morning. Have some tea.' },
    afternoon: { say: 'こんにちは。少し復習しましょうか。', reading: 'こんにちは。すこしふくしゅうしましょうか。', en: 'Hello. Shall we review a little?' },
    evening: { say: 'こんばんは。今日もよく来ましたね。', reading: 'こんばんは。きょうもよくきましたね。', en: "Good evening. I'm glad you came today too." },
    night: { say: '夜更かしはほどほどに。', reading: 'よふかしはほどほどに。', en: "Don't stay up too late." },
    done: [
      { say: 'お疲れさまでした。丁寧な勉強でしたね。', reading: 'おつかれさまでした。ていねいなべんきょうでしたね。', en: 'Good work. You studied with care.' },
      { say: '一歩ずつ、確かに進んでいますよ。', reading: 'いっぽずつ、たしかにすすんでいますよ。', en: 'Step by step, you are getting there.' },
    ],
    rest: { say: 'お茶の時間にしましょう。', reading: 'おちゃのじかんにしましょう。', en: "Let's make it tea time." },
    free: { say: '今日の分は終わりました。ゆっくり休んでください。', reading: 'きょうのぶんはおわりました。ゆっくりやすんでください。', en: "Today's work is done. Please rest well." },
  },
  rin_slang: {
    morning: { say: 'おっはよー！', en: 'Mooorning!' },
    afternoon: { say: 'よっ！ちょっとやってく？', en: 'Yo! Want to do a few?' },
    evening: { say: 'おかえりー！待ってた！', reading: 'おかえりー！まってた！', en: 'Welcome back! I was waiting!' },
    night: { say: 'え、まだ起きてんの？仲間じゃん。', reading: 'え、まだおきてんの？なかまじゃん。', en: "Wait, you're still up? Same." },
    done: [
      { say: 'やるじゃん！マジ天才！', reading: 'やるじゃん！マジてんさい！', en: 'Look at you! Actual genius!' },
      { say: 'おつー！', en: 'Nice work!' },
    ],
    rest: { say: '休憩！スマホじゃなくて、ちゃんと休んでね？', reading: 'きゅうけい！スマホじゃなくて、ちゃんとやすんでね？', en: 'Break! A real one, not your phone, okay?' },
    free: { say: '今日はもう終わり！遊ぼ！', reading: 'きょうはもうおわり！あそぼ！', en: "Done for today! Let's hang out!" },
  },
  sora_news: {
    morning: { say: 'おはようございます！本日もよろしくお願いいたします！', reading: 'おはようございます！ほんじつもよろしくおねがいいたします！', en: "Good morning! Let's have a great day!" },
    afternoon: { say: 'こんにちは！午後の部、始めましょう！', reading: 'こんにちは！ごごのぶ、はじめましょう！', en: "Hello! Let's begin the afternoon edition!" },
    evening: { say: 'こんばんは！今夜の特集は、復習です！', reading: 'こんばんは！こんやのとくしゅうは、ふくしゅうです！', en: "Good evening! Tonight's special: reviews!" },
    night: { say: '深夜放送へようこそ！', reading: 'しんやほうそうへようこそ！', en: 'Welcome to the late-night broadcast!' },
    done: [
      { say: 'お疲れさまでした！素晴らしい本番でした！', reading: 'おつかれさまでした！すばらしいほんばんでした！', en: 'Great work! What a performance!' },
      { say: '速報です！また一つ成長しました！', reading: 'そくほうです！またひとつせいちょうしました！', en: 'Breaking news! You just got better!' },
    ],
    rest: { say: 'ここで一旦、休憩です！', reading: 'ここでいったん、きゅうけいです！', en: "We'll be right back after this break!" },
    free: { say: '本日の放送は以上です！', reading: 'ほんじつのほうそうはいじょうです！', en: "That's all for today's broadcast!" },
  },
  yui_kanji: {
    morning: { say: 'おはよう。今日の事件は何かな？', reading: 'おはよう。きょうのじけんはなにかな？', en: "Good morning. What is today's case?" },
    afternoon: { say: '来たね。手がかりは揃っている。', reading: 'きたね。てがかりはそろっている。', en: 'There you are. The clues are in place.' },
    evening: { say: 'こんばんは。推理の時間だ。', reading: 'こんばんは。すいりのじかんだ。', en: 'Good evening. Time for some deduction.' },
    night: { say: '真夜中こそ、探偵の時間だ。', reading: 'まよなかこそ、たんていのじかんだ。', en: "Midnight is the detective's hour." },
    done: [
      { say: '見事だ。事件は解決した。', reading: 'みごとだ。じけんはかいけつした。', en: 'Splendid. Case closed.' },
      { say: 'ふふ、いい目をしている。', reading: 'ふふ、いいめをしている。', en: 'Heh. You have a good eye.' },
    ],
    rest: { say: '名探偵にも休息は必要だ。', reading: 'めいたんていにもきゅうそくはひつようだ。', en: 'Even a great detective needs rest.' },
    free: { say: '今日の謎は全て解けた。', reading: 'きょうのなぞはすべてとけた。', en: 'Every mystery of today is solved.' },
  },
};

/** Anyone's lines in the other languages that have some. */
const OTHER_LANGUAGES: Record<string, BuddyLines> = {
  zh: {
    morning: { say: '早上好！', reading: 'Zǎoshang hǎo!', en: 'Good morning!' },
    afternoon: { say: '你好！我们复习一下吧。', reading: 'Nǐ hǎo! Wǒmen fùxí yíxià ba.', en: "Hello! Let's review a little." },
    evening: { say: '晚上好！', reading: 'Wǎnshang hǎo!', en: 'Good evening!' },
    night: { say: '还没睡吗？', reading: 'Hái méi shuì ma?', en: 'Still awake?' },
    done: [{ say: '辛苦了！', reading: 'Xīnkǔ le!', en: 'Well done!' }],
    rest: { say: '休息一下吧。', reading: 'Xiūxi yíxià ba.', en: "Let's rest a little." },
    free: { say: '今天的学完了！', reading: 'Jīntiān de xué wán le!', en: "That's all for today!" },
  },
  ko: {
    morning: { say: '좋은 아침!', en: 'Good morning!' },
    afternoon: { say: '안녕! 조금 복습할까?', en: 'Hi! Shall we review a little?' },
    evening: { say: '좋은 저녁!', en: 'Good evening!' },
    night: { say: '아직 안 자?', en: 'Still awake?' },
    done: [{ say: '수고했어!', en: 'Well done!' }],
    rest: { say: '조금 쉬자.', en: "Let's rest a little." },
    free: { say: '오늘은 다 끝났어!', en: "That's all for today!" },
  },
  es: {
    morning: { say: '¡Buenos días!', en: 'Good morning!' },
    afternoon: { say: '¡Hola! ¿Repasamos un poco?', en: 'Hello! Shall we review a little?' },
    evening: { say: '¡Buenas noches!', en: 'Good evening!' },
    night: { say: '¿Todavía no duermes?', en: "Still not asleep?" },
    done: [{ say: '¡Buen trabajo!', en: 'Well done!' }],
    rest: { say: 'Descansemos un poco.', en: "Let's rest a little." },
    free: { say: '¡Ya está todo por hoy!', en: "That's all for today!" },
  },
  fr: {
    morning: { say: 'Bonjour !', en: 'Good morning!' },
    afternoon: { say: 'Salut ! On révise un peu ?', en: 'Hi! Shall we review a little?' },
    evening: { say: 'Bonsoir !', en: 'Good evening!' },
    night: { say: 'Tu ne dors pas encore ?', en: 'Not asleep yet?' },
    done: [{ say: 'Bien joué !', en: 'Well done!' }],
    rest: { say: 'On fait une petite pause.', en: "Let's take a little break." },
    free: { say: "C'est tout pour aujourd'hui !", en: "That's all for today!" },
  },
  de: {
    morning: { say: 'Guten Morgen!', en: 'Good morning!' },
    afternoon: { say: 'Hallo! Wiederholen wir ein bisschen?', en: 'Hello! Shall we review a little?' },
    evening: { say: 'Guten Abend!', en: 'Good evening!' },
    night: { say: 'Noch wach?', en: 'Still awake?' },
    done: [{ say: 'Gut gemacht!', en: 'Well done!' }],
    rest: { say: 'Machen wir eine kleine Pause.', en: "Let's take a little break." },
    free: { say: 'Das war alles für heute!', en: "That's all for today!" },
  },
};

/** The same lines in English only: said in English, nothing under them. */
function inEnglish(lines: BuddyLines): BuddyLines {
  const english = (line: BuddyLine): BuddyLine => ({ say: line.en, en: line.en });
  return { morning: english(lines.morning), afternoon: english(lines.afternoon), evening: english(lines.evening), night: english(lines.night), done: lines.done.map(english), rest: english(lines.rest), free: english(lines.free) };
}

/** Her lines in the subject's language (`language`, '' for a subject that isn't a language). */
export function buddyLines(characterId: string | undefined, language = 'ja'): BuddyLines {
  const own = (characterId && LINES[characterId]) || DEFAULT_LINES;
  if (language === 'ja') return own;
  return OTHER_LANGUAGES[language] ?? inEnglish(own);
}

/** Whether the lines in this language come with their English underneath. */
export const buddySpeaks = (language: string) => language === 'ja' || language in OTHER_LANGUAGES;

export function greetingFor(lines: BuddyLines, hour: number): BuddyLine {
  if (hour >= 5 && hour < 12) return lines.morning;
  if (hour >= 12 && hour < 18) return lines.afternoon;
  if (hour >= 18 && hour < 23) return lines.evening;
  return lines.night;
}

/** A line as something said: its English is its meaning, unless it is in English. */
export const saidOf = (line: BuddyLine): Said => ({ say: line.say, ...(line.reading && { reading: line.reading }), ...(line.en !== line.say && { meaning: line.en }) });
