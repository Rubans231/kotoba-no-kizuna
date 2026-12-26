import type { Said } from '../immersion';

/**
 * What a companion says of her errand in the city (quests.ts): its title,
 * how she asks, and what she says when it is done. In the language being
 * learned, with its reading (Japanese, Chinese) and its meaning; English for
 * a subject that isn't a language, or a language without lines here.
 * `{name}` is hers, `{place}` a district's.
 *
 * Inside the city's quests the text is the language's too (the world is
 * immersive): what to do next, her menu, the offer and its reward.
 */

export type QuestLine =
  | 'title0' | 'intro0' | 'title1' | 'intro1' | 'title2' | 'intro2' | 'title3' | 'intro3' | 'thanks' | 'didIt'
  | 'objBuy' | 'objGive' | 'objGo' | 'objAsk' | 'objRead' | 'objReturn' | 'objQuiz' | 'objDone' | 'chatWith' | 'needAnything' | 'giveDrink' | 'buyFirst' | 'tellHow' | 'quizMe' | 'accept' | 'notNow' | 'reward' | 'busy' | 'helpedAlready' | 'asks' | 'right' | 'notQuite' | 'next' | 'ok';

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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: 'Buy a drink at a vending machine',
  objGive: 'Bring the drink to {name}',
  objGo: 'Go to {place}',
  objAsk: 'Talk to people in {place}',
  objRead: 'Read shop signs',
  objReturn: 'Go back to {name}',
  objQuiz: "Answer {name}'s questions",
  objDone: 'Done',
  chatWith: 'Chat with {name}',
  needAnything: 'Need anything?',
  giveDrink: 'Give her the drink',
  buyFirst: 'Buy her a drink from a vending machine first',
  tellHow: 'Tell her how it went',
  quizMe: 'Quiz me',
  accept: 'Accept',
  notNow: 'Not now',
  reward: 'Reward: {xp} XP · {shards} shards · a closer bond',
  busy: 'You are on “{title}” for {name}.',
  helpedAlready: 'She smiles: you helped her already.',
  asks: '{name} asks',
  right: 'Right!',
  notQuite: 'Not quite.',
  next: 'Next',
  ok: 'OK',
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: ['自動販売機で飲み物を買う', 'じどうはんばいきでのみものをかう'],
  objGive: ['{name}に飲み物を届ける', '{name}にのみものをとどける'],
  objGo: ['{place}へ行く', '{place}へいく'],
  objAsk: ['{place}で人と話す', '{place}でひととはなす'],
  objRead: ['店の看板を読む', 'みせのかんばんをよむ'],
  objReturn: ['{name}のところに戻る', '{name}のところにもどる'],
  objQuiz: ['{name}の質問に答える', '{name}のしつもんにこたえる'],
  objDone: ['完了', 'かんりょう'],
  chatWith: ['{name}と話す', '{name}とはなす'],
  needAnything: ['何か手伝おうか？', 'なにかてつだおうか？'],
  giveDrink: ['飲み物をあげる', 'のみものをあげる'],
  buyFirst: ['先に自動販売機で飲み物を買ってね', 'さきにじどうはんばいきでのみものをかってね'],
  tellHow: ['どうだったか話す', 'どうだったかはなす'],
  quizMe: ['クイズを出して', 'クイズをだして'],
  accept: ['引き受ける', 'ひきうける'],
  notNow: ['今はいい', 'いまはいい'],
  reward: ['ごほうび：{xp} XP・{shards} シャード・もっと仲良くなれる', 'ごほうび：{xp} XP・{shards} シャード・もっとなかよくなれる'],
  busy: ['今は{name}の「{title}」の途中だよ。', 'いまは{name}の「{title}」のとちゅうだよ。'],
  helpedAlready: ['彼女はほほえむ。もう手伝ってあげたね。', 'かのじょはほほえむ。もうてつだってあげたね。'],
  asks: ['{name}の質問', '{name}のしつもん'],
  right: ['正解！', 'せいかい！'],
  notQuite: ['ちょっと違う。', 'ちょっとちがう。'],
  next: ['次へ', 'つぎへ'],
  ok: 'オーケー',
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: ['在自动售货机买饮料', 'Zài zìdòng shòuhuòjī mǎi yǐnliào'],
  objGive: ['把饮料带给{name}', 'Bǎ yǐnliào dài gěi {name}'],
  objGo: ['去{place}', 'Qù {place}'],
  objAsk: ['在{place}跟人聊天', 'Zài {place} gēn rén liáotiān'],
  objRead: ['读商店的招牌', 'Dú shāngdiàn de zhāopai'],
  objReturn: ['回到{name}那里', 'Huí dào {name} nàli'],
  objQuiz: ['回答{name}的问题', 'Huídá {name} de wèntí'],
  objDone: ['完成', 'Wánchéng'],
  chatWith: ['和{name}聊天', 'Hé {name} liáotiān'],
  needAnything: ['需要帮忙吗？', 'Xūyào bāngmáng ma?'],
  giveDrink: ['把饮料给她', 'Bǎ yǐnliào gěi tā'],
  buyFirst: ['先在自动售货机给她买饮料', 'Xiān zài zìdòng shòuhuòjī gěi tā mǎi yǐnliào'],
  tellHow: ['告诉她怎么样了', 'Gàosu tā zěnmeyàng le'],
  quizMe: ['考考我', 'Kǎokao wǒ'],
  accept: ['接受', 'Jiēshòu'],
  notNow: ['现在不行', 'Xiànzài bù xíng'],
  reward: ['奖励：{xp} 经验 · {shards} 碎片 · 关系更近', 'Jiǎnglì: {xp} jīngyàn · {shards} suìpiàn · guānxi gèng jìn'],
  busy: ['你正在帮{name}做“{title}”。', 'Nǐ zhèngzài bāng {name} zuò “{title}”.'],
  helpedAlready: ['她笑了：你已经帮过她了。', 'Tā xiào le: nǐ yǐjīng bāng guò tā le.'],
  asks: ['{name}问你', '{name} wèn nǐ'],
  right: ['对了！', 'Duì le!'],
  notQuite: ['不太对。', 'Bú tài duì.'],
  next: ['下一个', 'Xià yí gè'],
  ok: ['好', 'Hǎo'],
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: '자판기에서 음료수 사기',
  objGive: '{name}에게 음료수 가져다주기',
  objGo: '{place}에 가기',
  objAsk: '{place}에서 사람들과 이야기하기',
  objRead: '가게 간판 읽기',
  objReturn: '{name}에게 돌아가기',
  objQuiz: '{name}의 질문에 답하기',
  objDone: '완료',
  chatWith: '{name}하고 이야기하기',
  needAnything: '뭐 필요한 거 있어?',
  giveDrink: '음료수 주기',
  buyFirst: '먼저 자판기에서 음료수를 사 와',
  tellHow: '어땠는지 말해 주기',
  quizMe: '퀴즈 내 줘',
  accept: '수락',
  notNow: '지금은 괜찮아',
  reward: '보상: {xp} XP · 조각 {shards}개 · 더 가까운 사이',
  busy: '지금 {name}의 “{title}” 하는 중이야.',
  helpedAlready: '그녀가 웃어요. 이미 도와줬어요.',
  asks: '{name}의 질문',
  right: '정답!',
  notQuite: '조금 틀렸어.',
  next: '다음',
  ok: '확인',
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: 'Compra una bebida en una máquina expendedora',
  objGive: 'Lleva la bebida a {name}',
  objGo: 'Ve a {place}',
  objAsk: 'Habla con gente en {place}',
  objRead: 'Lee letreros de tiendas',
  objReturn: 'Vuelve con {name}',
  objQuiz: 'Responde a las preguntas de {name}',
  objDone: 'Hecho',
  chatWith: 'Hablar con {name}',
  needAnything: '¿Necesitas algo?',
  giveDrink: 'Darle la bebida',
  buyFirst: 'Primero cómprale una bebida en una máquina expendedora',
  tellHow: 'Contarle cómo fue',
  quizMe: '¡Pregúntame!',
  accept: 'Aceptar',
  notNow: 'Ahora no',
  reward: 'Recompensa: {xp} XP · {shards} fragmentos · más cercanía',
  busy: 'Estás con «{title}» para {name}.',
  helpedAlready: 'Sonríe: ya la ayudaste.',
  asks: '{name} pregunta',
  right: '¡Correcto!',
  notQuite: 'No exactamente.',
  next: 'Siguiente',
  ok: 'Vale',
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: 'Achète une boisson au distributeur',
  objGive: 'Apporte la boisson à {name}',
  objGo: 'Va à {place}',
  objAsk: 'Parle aux gens à {place}',
  objRead: 'Lis les enseignes des magasins',
  objReturn: 'Retourne voir {name}',
  objQuiz: 'Réponds aux questions de {name}',
  objDone: 'Terminé',
  chatWith: 'Parler avec {name}',
  needAnything: 'Tu as besoin de quelque chose ?',
  giveDrink: 'Lui donner la boisson',
  buyFirst: "Achète-lui d'abord une boisson au distributeur",
  tellHow: "Lui raconter comment ça s'est passé",
  quizMe: 'Interroge-moi',
  accept: 'Accepter',
  notNow: 'Pas maintenant',
  reward: 'Récompense : {xp} XP · {shards} éclats · un lien plus fort',
  busy: 'Tu fais « {title} » pour {name}.',
  helpedAlready: "Elle sourit : tu l'as déjà aidée.",
  asks: '{name} demande',
  right: 'Exact !',
  notQuite: 'Pas tout à fait.',
  next: 'Suivant',
  ok: "D'accord",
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
  // Her quest as the city shows it: what to do, her menu, the offer.
  objBuy: 'Kauf ein Getränk am Automaten',
  objGive: 'Bring {name} das Getränk',
  objGo: 'Geh nach {place}',
  objAsk: 'Sprich mit Leuten in {place}',
  objRead: 'Lies Ladenschilder',
  objReturn: 'Geh zurück zu {name}',
  objQuiz: 'Beantworte die Fragen von {name}',
  objDone: 'Fertig',
  chatWith: 'Mit {name} reden',
  needAnything: 'Brauchst du etwas?',
  giveDrink: 'Ihr das Getränk geben',
  buyFirst: 'Kauf ihr zuerst ein Getränk am Automaten',
  tellHow: 'Erzählen, wie es war',
  quizMe: 'Frag mich ab',
  accept: 'Annehmen',
  notNow: 'Jetzt nicht',
  reward: 'Belohnung: {xp} EP · {shards} Splitter · eine engere Bindung',
  busy: 'Du machst gerade „{title}“ für {name}.',
  helpedAlready: 'Sie lächelt: Du hast ihr schon geholfen.',
  asks: '{name} fragt',
  right: 'Richtig!',
  notQuite: 'Nicht ganz.',
  next: 'Weiter',
  ok: 'Okay',
};

const TABLES: Record<string, Table> = { ja: JA, zh: ZH, ko: KO, es: ES, fr: FR, de: DE };

/** What fills a slot: a name or number as it is, or something said with its own reading and meaning (a quest's title). */
export type Slot = string | number | Said;

/**
 * One of her lines in the language (English if there are none in it), with
 * the slots filled (`{name}`, `{place}`, `{title}`, `{xp}`, `{shards}`), its
 * reading and its English meaning. A reading that a filled slot put kanji
 * into (a district named in Japanese) is dropped. Pure.
 */
export function questLine(language: string, key: QuestLine, slots: Record<string, Slot | undefined> = {}): Said {
  const fill = (text: string, use: 'say' | 'reading' | 'meaning') =>
    text.replace(/\{(\w+)\}/g, (_, name: string) => {
      const slot = slots[name];
      if (slot === undefined) return '';
      if (typeof slot !== 'object') return String(slot);
      return use === 'reading' ? (slot.reading ?? slot.say) : use === 'meaning' ? (slot.meaning ?? slot.say) : slot.say;
    });
  const meaning = fill(EN[key], 'meaning');
  const raw = TABLES[language]?.[key];
  if (!raw) return { say: meaning };
  const [say, reading] = typeof raw === 'string' ? [raw, undefined] : raw;
  const read = reading && fill(reading, 'reading');
  return { say: fill(say, 'say'), ...(read && !(language === 'ja' && /\p{Script=Han}/u.test(read)) && { reading: read }), meaning };
}

/** A line with a count after it, "(1/3)", in the line, its reading and its meaning. Pure. */
export function counted(line: Said, count: number, of: number): Said {
  const add = (text: string) => `${text} (${count}/${of})`;
  return { say: add(line.say), ...(line.reading && { reading: add(line.reading) }), ...(line.meaning && { meaning: add(line.meaning) }) };
}

/** A line as a hover text: as said, its reading and its meaning. Pure. */
export function hoverOf(said: Said): string {
  return [said.say, said.reading, said.meaning].filter((t, i, all) => t && all.indexOf(t) === i).join(' · ');
}
