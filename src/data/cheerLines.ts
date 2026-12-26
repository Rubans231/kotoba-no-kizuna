import type { Said } from '../lib/immersion';

/**
 * What the favourite says (src/lib/cheers.ts) until her own lines are
 * written, in the language being learned: each line with its reading
 * (Japanese, Chinese) and its meaning. English for a subject that isn't a
 * language, or a language without lines here.
 */
export type CheerMomentKey = 'greet_morning' | 'greet_day' | 'greet_evening' | 'greet_night' | 'review_start' | 'review_streak' | 'review_struggle' | 'review_done';

type Lines = Record<CheerMomentKey, Said>;

const EN: Lines = {
  greet_morning: { say: 'Morning! Ready for today?' },
  greet_day: { say: "Hey, you're here! Let's do this." },
  greet_evening: { say: 'Evening! A little study before you rest?' },
  greet_night: { say: "Up this late? Let's make it count." },
  review_start: { say: "Alright, let's go! You've got this." },
  review_streak: { say: 'Look at you go! Keep it up!' },
  review_struggle: { say: 'Hey, misses are how it sticks. Keep going!' },
  review_done: { say: 'All done! I knew you could do it.' },
};

const JA: Lines = {
  greet_morning: { say: 'おはよう！今日もがんばろうね。', reading: 'おはよう！きょうもがんばろうね。', meaning: "Morning! Let's do our best today too." },
  greet_day: { say: 'あ、来た来た！やろっか。', reading: 'あ、きたきた！やろっか。', meaning: "Oh, you're here! Shall we?" },
  greet_evening: { say: 'こんばんは！寝る前にちょっとだけ勉強する？', reading: 'こんばんは！ねるまえにちょっとだけべんきょうする？', meaning: 'Evening! A little study before bed?' },
  greet_night: { say: 'こんな時間まで起きてるの？じゃあ、がんばろう。', reading: 'こんなじかんまでおきてるの？じゃあ、がんばろう。', meaning: "Up this late? Then let's make it count." },
  review_start: { say: 'よし、始めよう！きっとできるよ。', reading: 'よし、はじめよう！きっとできるよ。', meaning: "Alright, let's start! You can do it." },
  review_streak: { say: 'すごい！その調子！', reading: 'すごい！そのちょうし！', meaning: 'Amazing! Keep it up!' },
  review_struggle: { say: '間違えても大丈夫。続けよう！', reading: 'まちがえてもだいじょうぶ。つづけよう！', meaning: "Mistakes are fine. Let's keep going!" },
  review_done: { say: 'おつかれさま！よくがんばったね。', meaning: 'Well done! You worked hard.' },
};

const ZH: Lines = {
  greet_morning: { say: '早上好！今天也加油吧。', reading: 'Zǎoshang hǎo! Jīntiān yě jiāyóu ba.', meaning: "Good morning! Let's do our best today too." },
  greet_day: { say: '你来啦！我们开始吧。', reading: 'Nǐ lái la! Wǒmen kāishǐ ba.', meaning: "You're here! Let's start." },
  greet_evening: { say: '晚上好！睡觉前学一点儿吗？', reading: 'Wǎnshang hǎo! Shuìjiào qián xué yìdiǎnr ma?', meaning: 'Good evening! A little study before bed?' },
  greet_night: { say: '这么晚还没睡？那就好好学吧。', reading: 'Zhème wǎn hái méi shuì? Nà jiù hǎohǎo xué ba.', meaning: "Still up this late? Then let's study well." },
  review_start: { say: '好，开始吧！你一定行。', reading: 'Hǎo, kāishǐ ba! Nǐ yídìng xíng.', meaning: "Okay, let's start! You can do it." },
  review_streak: { say: '太棒了！继续加油！', reading: 'Tài bàng le! Jìxù jiāyóu!', meaning: 'Great! Keep it up!' },
  review_struggle: { say: '错了也没关系。继续吧！', reading: 'Cuò le yě méi guānxi. Jìxù ba!', meaning: "Getting it wrong is okay. Let's keep going!" },
  review_done: { say: '辛苦了！你做得很好。', reading: 'Xīnkǔ le! Nǐ zuò de hěn hǎo.', meaning: 'Good work! You did very well.' },
};

const KO: Lines = {
  greet_morning: { say: '좋은 아침! 오늘도 힘내자.', meaning: "Good morning! Let's do our best today too." },
  greet_day: { say: '왔구나! 시작하자.', meaning: "You're here! Let's start." },
  greet_evening: { say: '안녕! 자기 전에 조금 공부할까?', meaning: 'Hi! Shall we study a little before bed?' },
  greet_night: { say: '아직 안 자? 그럼 열심히 하자.', meaning: "Still up? Then let's work hard." },
  review_start: { say: '좋아, 시작하자! 넌 할 수 있어.', meaning: "Okay, let's start! You can do it." },
  review_streak: { say: '대단해! 계속 그렇게 해!', meaning: 'Amazing! Keep it up!' },
  review_struggle: { say: '틀려도 괜찮아. 계속하자!', meaning: "It's okay to get it wrong. Let's keep going!" },
  review_done: { say: '수고했어! 정말 잘했어.', meaning: 'Good work! You did really well.' },
};

const ES: Lines = {
  greet_morning: { say: '¡Buenos días! ¿Empezamos el día?', meaning: 'Good morning! Shall we start the day?' },
  greet_day: { say: '¡Hola, ya estás aquí! Vamos.', meaning: "Hi, you're here! Let's go." },
  greet_evening: { say: '¡Buenas noches! ¿Estudiamos un poco antes de descansar?', meaning: 'Good evening! Shall we study a little before resting?' },
  greet_night: { say: '¿A estas horas? Pues que valga la pena.', meaning: "At this hour? Then let's make it count." },
  review_start: { say: '¡Vamos! Tú puedes.', meaning: "Let's go! You can do it." },
  review_streak: { say: '¡Increíble! ¡Sigue así!', meaning: 'Amazing! Keep it up!' },
  review_struggle: { say: 'Equivocarse es parte de aprender. ¡Sigue!', meaning: 'Getting it wrong is part of learning. Keep going!' },
  review_done: { say: '¡Terminado! Sabía que podías.', meaning: 'Done! I knew you could.' },
};

const FR: Lines = {
  greet_morning: { say: 'Bonjour ! On commence la journée ?', meaning: 'Good morning! Shall we start the day?' },
  greet_day: { say: 'Ah, te voilà ! On y va.', meaning: "Ah, there you are! Let's go." },
  greet_evening: { say: "Bonsoir ! Un peu d'étude avant de te reposer ?", meaning: 'Good evening! A little study before you rest?' },
  greet_night: { say: 'À cette heure-ci ? Alors, profitons-en.', meaning: "At this hour? Then let's make the most of it." },
  review_start: { say: 'Allez, on commence ! Tu peux le faire.', meaning: "Come on, let's start! You can do it." },
  review_streak: { say: 'Génial ! Continue comme ça !', meaning: 'Great! Keep it up!' },
  review_struggle: { say: "Se tromper, c'est apprendre. Continue !", meaning: 'Getting it wrong is learning. Keep going!' },
  review_done: { say: 'Fini ! Je savais que tu pouvais le faire.', meaning: 'Done! I knew you could do it.' },
};

const DE: Lines = {
  greet_morning: { say: 'Guten Morgen! Bereit für heute?', meaning: 'Good morning! Ready for today?' },
  greet_day: { say: "Hey, da bist du ja! Los geht's.", meaning: "Hey, there you are! Let's go." },
  greet_evening: { say: 'Guten Abend! Ein bisschen lernen vor dem Schlafen?', meaning: 'Good evening! A little study before bed?' },
  greet_night: { say: 'So spät noch wach? Dann nutzen wir die Zeit.', meaning: "Still up this late? Then let's use the time." },
  review_start: { say: "Los geht's! Du schaffst das.", meaning: "Here we go! You can do it." },
  review_streak: { say: 'Super! Weiter so!', meaning: 'Great! Keep it up!' },
  review_struggle: { say: 'Fehler gehören dazu. Mach weiter!', meaning: 'Mistakes are part of it. Keep going!' },
  review_done: { say: 'Geschafft! Ich wusste, dass du das kannst.', meaning: 'Done! I knew you could do it.' },
};

const TABLES: Record<string, Lines> = { en: EN, ja: JA, zh: ZH, ko: KO, es: ES, fr: FR, de: DE };

/** The stand-in line for a moment, in the language (English if there are none). */
export function genericCheer(language: string, moment: CheerMomentKey): Said {
  return (TABLES[language] ?? EN)[moment];
}

/** Whether there are stand-in lines in this language. */
export const hasGenericCheers = (language: string) => language in TABLES;
