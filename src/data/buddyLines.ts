/** What the companion says around studying. Written by hand, so it works without the model server. */
export interface BuddyLine {
  jp: string;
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
  morning: { jp: 'おはよう！', en: 'Good morning!' },
  afternoon: { jp: 'こんにちは！', en: 'Hello!' },
  evening: { jp: 'こんばんは！', en: 'Good evening!' },
  night: { jp: 'まだ起きてるの？', en: 'Still awake?' },
  done: [{ jp: 'お疲れさま！', en: 'Well done!' }],
  rest: { jp: 'ちょっと休もう。', en: "Let's rest a little." },
  free: { jp: '今日の分は終わったよ！', en: "That's all for today!" },
};

const LINES: Record<string, BuddyLines> = {
  aoi_grammar: {
    morning: { jp: 'おはようございます。お茶をどうぞ。', en: 'Good morning. Have some tea.' },
    afternoon: { jp: 'こんにちは。少し復習しましょうか。', en: 'Hello. Shall we review a little?' },
    evening: { jp: 'こんばんは。今日もよく来ましたね。', en: "Good evening. I'm glad you came today too." },
    night: { jp: '夜更かしはほどほどに。', en: "Don't stay up too late." },
    done: [
      { jp: 'お疲れさまでした。丁寧な勉強でしたね。', en: 'Good work. You studied with care.' },
      { jp: '一歩ずつ、確かに進んでいますよ。', en: 'Step by step, you are getting there.' },
    ],
    rest: { jp: 'お茶の時間にしましょう。', en: "Let's make it tea time." },
    free: { jp: '今日の分は終わりました。ゆっくり休んでください。', en: "Today's work is done. Please rest well." },
  },
  rin_slang: {
    morning: { jp: 'おっはよー！', en: 'Mooorning!' },
    afternoon: { jp: 'よっ！ちょっとやってく？', en: 'Yo! Want to do a few?' },
    evening: { jp: 'おかえりー！待ってた！', en: 'Welcome back! I was waiting!' },
    night: { jp: 'え、まだ起きてんの？仲間じゃん。', en: "Wait, you're still up? Same." },
    done: [
      { jp: 'やるじゃん！マジ天才！', en: 'Look at you! Actual genius!' },
      { jp: 'おつー！', en: 'Nice work!' },
    ],
    rest: { jp: '休憩！スマホじゃなくて、ちゃんと休んでね？', en: 'Break! A real one, not your phone, okay?' },
    free: { jp: '今日はもう終わり！遊ぼ！', en: "Done for today! Let's hang out!" },
  },
  sora_news: {
    morning: { jp: 'おはようございます！本日もよろしくお願いいたします！', en: "Good morning! Let's have a great day!" },
    afternoon: { jp: 'こんにちは！午後の部、始めましょう！', en: "Hello! Let's begin the afternoon edition!" },
    evening: { jp: 'こんばんは！今夜の特集は、復習です！', en: "Good evening! Tonight's special: reviews!" },
    night: { jp: '深夜放送へようこそ！', en: 'Welcome to the late-night broadcast!' },
    done: [
      { jp: 'お疲れさまでした！素晴らしい本番でした！', en: 'Great work! What a performance!' },
      { jp: '速報です！また一つ成長しました！', en: 'Breaking news! You just got better!' },
    ],
    rest: { jp: 'ここで一旦、休憩です！', en: "We'll be right back after this break!" },
    free: { jp: '本日の放送は以上です！', en: "That's all for today's broadcast!" },
  },
  yui_kanji: {
    morning: { jp: 'おはよう。今日の事件は何かな？', en: "Good morning. What is today's case?" },
    afternoon: { jp: '来たね。手がかりは揃っている。', en: 'There you are. The clues are in place.' },
    evening: { jp: 'こんばんは。推理の時間だ。', en: 'Good evening. Time for some deduction.' },
    night: { jp: '真夜中こそ、探偵の時間だ。', en: "Midnight is the detective's hour." },
    done: [
      { jp: '見事だ。事件は解決した。', en: 'Splendid. Case closed.' },
      { jp: 'ふふ、いい目をしている。', en: 'Heh. You have a good eye.' },
    ],
    rest: { jp: '名探偵にも休息は必要だ。', en: 'Even a great detective needs rest.' },
    free: { jp: '今日の謎は全て解けた。', en: 'Every mystery of today is solved.' },
  },
};

export function buddyLines(characterId: string | undefined): BuddyLines {
  return (characterId && LINES[characterId]) || DEFAULT_LINES;
}

export function greetingFor(lines: BuddyLines, hour: number): BuddyLine {
  if (hour >= 5 && hour < 12) return lines.morning;
  if (hour >= 12 && hour < 18) return lines.afternoon;
  if (hour >= 18 && hour < 23) return lines.evening;
  return lines.night;
}
