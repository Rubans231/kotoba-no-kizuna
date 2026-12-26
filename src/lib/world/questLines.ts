import type { Said } from '../immersion';

/**
 * What a companion says of her errand in the city (quests.ts): its title,
 * how she asks, and what she says when it is done. In the language being
 * learned, with its reading (Japanese, Chinese) and its meaning; English for
 * a subject that isn't a language, or a language without lines here.
 * `{name}` is hers, `{place}` a district's.
 */

export type QuestLine = 'title0' | 'intro0' | 'title1' | 'intro1' | 'title2' | 'intro2' | 'title3' | 'intro3' | 'thanks' | 'didIt';

type Table = Record<QuestLine, string | [string, string]>;

const EN: Record<QuestLine, string> = {
  title0: 'A drink for {name}',
  intro0: "I'm so thirsty... Could you get me something from a vending machine? Read what it says before you buy!",
  title1: 'Ask around {place}',
  intro1: 'Go to {place} and talk to three people there. Listen to how they speak, then come back and tell me!',
  title2: 'Read the street',
  intro2: 'The shop signs around {place} are a lesson in themselves. Read three of them, then come back.',
  title3: "{name}'s quiz",
  intro3: "Let's see what stuck! Get three of my questions right.",
  thanks: 'Thank you! Just what I needed.',
  didIt: 'You did it! See, you understood more than you thought.',
};

const JA: Table = {
  title0: ['{name}に飲み物を', '{name}にのみものを'],
  intro0: ['のどがかわいた…自動販売機で何か買ってきてくれる？買う前に、書いてあることを読んでね！', 'のどがかわいた…じどうはんばいきでなにかかってきてくれる？かうまえに、かいてあることをよんでね！'],
  title1: ['{place}で聞いてみよう', '{place}できいてみよう'],
  intro1: ['{place}に行って、三人と話してきて。みんなの話し方をよく聞いて、戻ってきたら教えてね！', '{place}にいって、さんにんとはなしてきて。みんなのはなしかたをよくきいて、もどってきたらおしえてね！'],
  title2: ['町を読もう', 'まちをよもう'],
  intro2: ['{place}の店の看板は、それだけで勉強になるよ。三つ読んだら、戻ってきてね。', '{place}のみせのかんばんは、それだけでべんきょうになるよ。みっつよんだら、もどってきてね。'],
  title3: '{name}のクイズ',
  intro3: ['覚えているかな？私の質問に三つ正解してね！', 'おぼえているかな？わたしのしつもんにみっつせいかいしてね！'],
  thanks: 'ありがとう！ちょうどほしかったの。',
  didIt: ['できたね！思ったより分かったでしょ？', 'できたね！おもったよりわかったでしょ？'],
};

const ZH: Table = {
  title0: ['给{name}买饮料', 'Gěi {name} mǎi yǐnliào'],
  intro0: ['我好渴啊……你能去自动售货机帮我买点喝的吗？买之前先看看上面写的字！', 'Wǒ hǎo kě a…… Nǐ néng qù zìdòng shòuhuòjī bāng wǒ mǎi diǎn hē de ma? Mǎi zhīqián xiān kànkan shàngmiàn xiě de zì!'],
  title1: ['去{place}问问', 'Qù {place} wènwen'],
  intro1: ['去{place}跟三个人聊聊。听听他们怎么说话，然后回来告诉我！', 'Qù {place} gēn sān gè rén liáoliao. Tīngting tāmen zěnme shuōhuà, ránhòu huílái gàosu wǒ!'],
  title2: ['读读街上的字', 'Dúdu jiē shang de zì'],
  intro2: ['{place}附近的招牌本身就是一堂课。读三个，然后回来。', '{place} fùjìn de zhāopai běnshēn jiù shì yì táng kè. Dú sān gè, ránhòu huílái.'],
  title3: ['{name}的小测验', '{name} de xiǎo cèyàn'],
  intro3: ['看看你记住了多少！答对我三个问题。', 'Kànkan nǐ jìzhù le duōshao! Dá duì wǒ sān gè wèntí.'],
  thanks: ['谢谢！正是我需要的。', 'Xièxie! Zhèng shì wǒ xūyào de.'],
  didIt: ['你做到了！你看，你懂的比你想的多。', 'Nǐ zuò dào le! Nǐ kàn, nǐ dǒng de bǐ nǐ xiǎng de duō.'],
};

const KO: Table = {
  title0: '{name}에게 음료수를',
  intro0: '너무 목말라… 자판기에서 뭐 좀 사다 줄래? 사기 전에 써 있는 걸 읽어 봐!',
  title1: '{place}에서 물어보기',
  intro1: '{place}에 가서 세 사람과 이야기해 봐. 어떻게 말하는지 잘 듣고, 돌아와서 알려 줘!',
  title2: '거리 읽기',
  intro2: '{place} 주변 가게 간판은 그 자체로 공부가 돼. 세 개 읽고 돌아와.',
  title3: '{name}의 퀴즈',
  intro3: '얼마나 기억하는지 볼까? 내 질문 세 개를 맞혀 봐!',
  thanks: '고마워! 딱 필요했어.',
  didIt: '해냈구나! 봐, 생각보다 많이 알아들었지?',
};

const ES: Table = {
  title0: 'Una bebida para {name}',
  intro0: '¡Qué sed tengo! ¿Me traes algo de una máquina expendedora? ¡Lee lo que dice antes de comprar!',
  title1: 'Pregunta por {place}',
  intro1: 'Ve a {place} y habla con tres personas. Escucha cómo hablan, ¡y luego vuelve a contármelo!',
  title2: 'Lee la calle',
  intro2: 'Los letreros de las tiendas de {place} son toda una lección. Lee tres y luego vuelve.',
  title3: 'La prueba de {name}',
  intro3: '¡A ver qué recuerdas! Acierta tres de mis preguntas.',
  thanks: '¡Gracias! Justo lo que necesitaba.',
  didIt: '¡Lo lograste! ¿Ves? Entendiste más de lo que pensabas.',
};

const FR: Table = {
  title0: 'Une boisson pour {name}',
  intro0: "J'ai tellement soif… Tu peux m'acheter quelque chose au distributeur ? Lis bien ce qui est écrit avant d'acheter !",
  title1: 'Va demander à {place}',
  intro1: 'Va à {place} et parle à trois personnes. Écoute comment elles parlent, puis reviens me raconter !',
  title2: 'Lis la rue',
  intro2: 'Les enseignes des magasins autour de {place} sont une leçon à elles seules. Lis-en trois, puis reviens.',
  title3: 'Le quiz de {name}',
  intro3: 'Voyons ce que tu as retenu ! Réponds juste à trois de mes questions.',
  thanks: "Merci ! C'est exactement ce qu'il me fallait.",
  didIt: 'Tu as réussi ! Tu vois, tu as compris plus que tu ne le pensais.',
};

const DE: Table = {
  title0: 'Ein Getränk für {name}',
  intro0: 'Ich habe so Durst… Holst du mir etwas aus dem Automaten? Lies, was draufsteht, bevor du kaufst!',
  title1: 'Frag in {place} herum',
  intro1: 'Geh nach {place} und sprich mit drei Leuten. Hör zu, wie sie sprechen, und dann erzähl es mir!',
  title2: 'Lies die Straße',
  intro2: 'Die Ladenschilder in {place} sind eine Lektion für sich. Lies drei davon und komm dann zurück.',
  title3: '{name}s Quiz',
  intro3: 'Mal sehen, was hängen geblieben ist! Beantworte drei meiner Fragen richtig.',
  thanks: 'Danke! Genau das, was ich brauchte.',
  didIt: 'Du hast es geschafft! Siehst du, du hast mehr verstanden, als du dachtest.',
};

const TABLES: Record<string, Table> = { ja: JA, zh: ZH, ko: KO, es: ES, fr: FR, de: DE };

/**
 * One of her lines in the language (English if there are none in it), with
 * the slots filled, its reading and its English meaning. A reading that a
 * filled slot put kanji into (a district named in Japanese) is dropped. Pure.
 */
export function questLine(language: string, key: QuestLine, slots: { name?: string; place?: string } = {}): Said {
  const fill = (text: string) => text.replace(/\{(name|place)\}/g, (_, slot: 'name' | 'place') => slots[slot] ?? '');
  const meaning = fill(EN[key]);
  const raw = TABLES[language]?.[key];
  if (!raw) return { say: meaning };
  const [say, reading] = typeof raw === 'string' ? [raw, undefined] : raw;
  const read = reading && fill(reading);
  return { say: fill(say), ...(read && !(language === 'ja' && /\p{Script=Han}/u.test(read)) && { reading: read }), meaning };
}
