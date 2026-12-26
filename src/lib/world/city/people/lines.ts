import type { Phrase } from '../encounters';

/**
 * What people in the city say: on the phone, to whoever walks with them, to
 * themselves when something goes wrong, and to the player. Everyday language
 * in the language being learned, each line with its meaning in English (and
 * its reading in kana or pinyin). Another language: the English lines.
 *
 * Lines of a group are in the same order in every language; in `pairs` and
 * `child` they go two by two, a line and its answer. `{name}` and `{place}`
 * are filled in.
 */

export type Group =
  | 'greet'
  | 'busy'
  | 'wary'
  | 'name'
  | 'bye'
  | 'again'
  | 'accept'
  | 'declineWary'
  | 'declineProud'
  | 'declineHurry'
  | 'thanks'
  | 'drinkYes'
  | 'drinkNo'
  | 'lostAsk'
  | 'lostFollow'
  | 'lostThanks'
  | 'lostGiveUp'
  | 'dontKnowReply'
  | 'heavy'
  | 'lost'
  | 'spill'
  | 'nod'
  | 'phone'
  | 'pairs'
  | 'child'
  | 'items'
  | Doing
  | Said;

/** What they are doing, when asked. */
export type Doing =
  | 'doing_home'
  | 'doing_work'
  | 'doing_school'
  | 'doing_thirst'
  | 'doing_hunger'
  | 'doing_rest'
  | 'doing_shop'
  | 'doing_social'
  | 'doing_dog'
  | 'doing_deliver'
  | 'doing_sightsee'
  | 'doing_jog'
  | 'doing_sweep'
  | 'doing_bus'
  | 'doing_car'
  | 'doing_pickup'
  | 'doing_lost';

/** What the player says, from the choices. */
export type Said = 'p_hello' | 'p_help' | 'p_doing' | 'p_name' | 'p_drink' | 'p_guide' | 'p_dontKnow' | 'p_bye' | 'p_insist';

/** A line: as said, or as said and its reading. */
type Line = string | [string, string];
type Table = Record<Group, Line[]>;

const EN: Table = {
  greet: ['Hello.', 'Yes? Can I help you?', 'Oh, hi there!'],
  busy: ['Sorry, I’m in a hurry!', 'Sorry, not now…'],
  wary: ['…Yes? What is it?'],
  name: ['I’m {name}.', 'My name is {name}. Nice to meet you.'],
  bye: ['See you!', 'Take care.', 'Bye-bye!'],
  again: ['Oh, we meet again!', 'Nice to see you again.'],
  accept: ['Really? That would help a lot. Thank you!', 'Oh, would you? Thanks!'],
  declineWary: ['No, thank you. I’m fine.'],
  declineProud: ['Thanks, but I can manage by myself.'],
  declineHurry: ['Thanks, but I’m in a hurry!'],
  thanks: ['Thank you so much!', 'Thanks, that’s very kind of you.'],
  drinkYes: ['For me? Thank you, I was thirsty!'],
  drinkNo: ['No thanks, I’m fine.'],
  lostAsk: ['Excuse me, where is {place}?'],
  lostFollow: ['Really? Thank you, I’ll follow you.'],
  lostThanks: ['We’re here! Thank you so much!'],
  lostGiveUp: ['Never mind, I’ll look for it myself.'],
  dontKnowReply: ['I see… thanks anyway.'],
  heavy: ['Ugh, so heavy…', 'Phew… just a little more.'],
  lost: ['Hmm… where is it?', 'Which way was it…'],
  spill: ['Oh no!', 'Ah, my shopping…'],
  nod: ['Good morning.', 'Excuse me.'],
  phone: [
    'Hello? Yes, it’s me.',
    'I’m on my way now.',
    'I’ll be about ten minutes late, sorry.',
    'Shall we meet at the station?',
    'Should I buy milk on the way home?',
    'Really? That’s great!',
    'No way!',
    'Yes, yes, I get it.',
    'What time does the meeting start?',
    'Okay, see you later. Bye!',
  ],
  pairs: [
    'Nice weather today, isn’t it?', 'Yes, it’s nice and warm.',
    'What shall we eat?', 'How about noodles?',
    'Did you see the news?', 'No, what happened?',
    'What are you doing this weekend?', 'I’m going to see a film.',
    'What a long day!', 'It really was. Let’s get a coffee.',
    'That shop is new, isn’t it?', 'Let’s go in later.',
  ],
  child: ['I want an ice cream!', 'After lunch.', 'Are we there yet?', 'Almost.', 'Look, a doggy!', 'Don’t run off.'],
  items: ['an apple', 'bread', 'milk', 'eggs', 'an orange', 'a tomato'],
  doing_home: ['I’m on my way home.'],
  doing_work: ['I’m going to work.'],
  doing_school: ['I’m going to class.'],
  doing_thirst: ['I’m going to get something to drink.'],
  doing_hunger: ['I’m going to get something to eat.'],
  doing_rest: ['I’m taking a little rest.'],
  doing_shop: ['I’m doing some shopping.'],
  doing_social: ['I’m out with a friend.'],
  doing_dog: ['I’m walking my dog.'],
  doing_deliver: ['I’m delivering a parcel.'],
  doing_sightsee: ['I’m sightseeing.'],
  doing_jog: ['I’m out for a run.'],
  doing_sweep: ['I’m cleaning the street.'],
  doing_bus: ['I’m waiting for the bus.'],
  doing_car: ['I’m taking my suitcases to the car.'],
  doing_pickup: ['I dropped my shopping…'],
  doing_lost: ['I’m a bit lost.'],
  p_hello: ['Hello!'],
  p_help: ['Can I help you?'],
  p_doing: ['What are you doing?'],
  p_name: ['What’s your name?'],
  p_drink: ['Would you like a drink?'],
  p_guide: ['I’ll show you the way. Follow me.'],
  p_dontKnow: ['Sorry, I don’t know.'],
  p_bye: ['Goodbye!'],
  p_insist: ['Are you sure? It’s no trouble at all.'],
};

const JA: Table = {
  greet: [['こんにちは。', 'こんにちは'], ['はい？何かご用ですか？', 'はい？なにかごようですか'], ['あ、どうも！', 'あ、どうも']],
  busy: [['すみません、急いでいるので！', 'すみません、いそいでいるので'], ['ごめんなさい、今はちょっと…', 'ごめんなさい、いまはちょっと']],
  wary: [['…はい？何でしょう？', 'はい？なんでしょう']],
  name: [['{name}です。', '{name}です'], ['{name}と申します。よろしくお願いします。', '{name}ともうします。よろしくおねがいします']],
  bye: [['またね！', 'またね'], ['お気をつけて。', 'おきをつけて'], ['じゃあ、失礼します。', 'じゃあ、しつれいします']],
  again: [['あ、また会いましたね！', 'あ、またあいましたね'], ['また会えてうれしいです。', 'またあえてうれしいです']],
  accept: [['本当ですか？助かります。ありがとうございます！', 'ほんとうですか？たすかります。ありがとうございます'], ['え、いいんですか？ありがとう！', 'え、いいんですか？ありがとう']],
  declineWary: [['いえ、結構です。大丈夫です。', 'いえ、けっこうです。だいじょうぶです']],
  declineProud: [['ありがとう、でも自分でできますから。', 'ありがとう、でもじぶんでできますから']],
  declineHurry: [['ありがとう、でも急いでいるので！', 'ありがとう、でもいそいでいるので']],
  thanks: [['本当にありがとうございました！', 'ほんとうにありがとうございました'], ['ありがとう、優しいですね。', 'ありがとう、やさしいですね']],
  drinkYes: [['え、私に？ありがとう、のどが渇いていたんです！', 'え、わたしに？ありがとう、のどがかわいていたんです']],
  drinkNo: [['いえ、大丈夫です。ありがとう。', 'いえ、だいじょうぶです。ありがとう']],
  lostAsk: [['すみません、{place}はどこですか？', 'すみません、{place}はどこですか']],
  lostFollow: [['本当ですか？ありがとう、ついて行きます。', 'ほんとうですか？ありがとう、ついていきます']],
  lostThanks: [['着きました！本当にありがとう！', 'つきました！ほんとうにありがとう']],
  lostGiveUp: [['やっぱり自分で探します。', 'やっぱりじぶんでさがします']],
  dontKnowReply: [['そうですか…でもありがとう。', 'そうですか…でもありがとう']],
  heavy: [['うう、重い…', 'うう、おもい'], ['ふう…あと少し。', 'ふう…あとすこし']],
  lost: [['うーん…どこだろう？', 'うーん…どこだろう'], ['どっちだったかな…', 'どっちだったかな']],
  spill: [['あっ、しまった！', 'あっ、しまった'], ['ああ、買い物が…', 'ああ、かいものが']],
  nod: [['おはようございます。', 'おはようございます'], ['すみません。', 'すみません']],
  phone: [
    ['もしもし？うん、私。', 'もしもし？うん、わたし'],
    ['今、向かっているところ。', 'いま、むかっているところ'],
    ['十分くらい遅れる。ごめんね。', 'じゅっぷんくらいおくれる。ごめんね'],
    ['駅で会おうか？', 'えきであおうか'],
    ['牛乳、買って帰ろうか？', 'ぎゅうにゅう、かってかえろうか'],
    ['本当？よかった！', 'ほんとう？よかった'],
    ['えー、うそでしょ！', 'えー、うそでしょ'],
    ['はいはい、わかった。', 'はいはい、わかった'],
    ['会議は何時から？', 'かいぎはなんじから'],
    ['じゃあ、またあとで。バイバイ！', 'じゃあ、またあとで。ばいばい'],
  ],
  pairs: [
    ['今日はいい天気だね。', 'きょうはいいてんきだね'], ['うん、暖かいね。', 'うん、あたたかいね'],
    ['何食べる？', 'なにたべる'], ['麺類はどう？', 'めんるいはどう'],
    ['ニュース見た？', 'にゅーすみた'], ['ううん、何があったの？', 'ううん、なにがあったの'],
    ['週末、何するの？', 'しゅうまつ、なにするの'], ['映画を見に行くよ。', 'えいがをみにいくよ'],
    ['今日は長い一日だった！', 'きょうはながいいちにちだった'], ['本当に。コーヒー飲もうか。', 'ほんとうに。こーひーのもうか'],
    ['あの店、新しいよね？', 'あのみせ、あたらしいよね'], ['あとで入ってみよう。', 'あとではいってみよう'],
  ],
  child: [
    ['アイス食べたい！', 'あいすたべたい'], ['お昼ご飯のあとでね。', 'おひるごはんのあとでね'],
    ['まだ着かないの？', 'まだつかないの'], ['もうすぐだよ。', 'もうすぐだよ'],
    ['見て、ワンちゃん！', 'みて、わんちゃん'], ['走らないでね。', 'はしらないでね'],
  ],
  items: [['りんご', 'りんご'], ['パン', 'ぱん'], ['牛乳', 'ぎゅうにゅう'], ['卵', 'たまご'], ['みかん', 'みかん'], ['トマト', 'とまと']],
  doing_home: [['家に帰るところです。', 'いえにかえるところです']],
  doing_work: [['仕事に行くところです。', 'しごとにいくところです']],
  doing_school: [['授業に行くところです。', 'じゅぎょうにいくところです']],
  doing_thirst: [['何か飲み物を買いに行きます。', 'なにかのみものをかいにいきます']],
  doing_hunger: [['何か食べに行くところです。', 'なにかたべにいくところです']],
  doing_rest: [['ちょっと休んでいます。', 'ちょっとやすんでいます']],
  doing_shop: [['買い物をしています。', 'かいものをしています']],
  doing_social: [['友達と出かけています。', 'ともだちとでかけています']],
  doing_dog: [['犬の散歩をしています。', 'いぬのさんぽをしています']],
  doing_deliver: [['荷物を届けています。', 'にもつをとどけています']],
  doing_sightsee: [['観光しています。', 'かんこうしています']],
  doing_jog: [['ジョギング中です。', 'じょぎんぐちゅうです']],
  doing_sweep: [['道を掃除しています。', 'みちをそうじしています']],
  doing_bus: [['バスを待っています。', 'ばすをまっています']],
  doing_car: [['スーツケースを車まで運んでいるんです。', 'すーつけーすをくるままではこんでいるんです']],
  doing_pickup: [['買い物袋を落としちゃって…', 'かいものぶくろをおとしちゃって']],
  doing_lost: [['ちょっと道に迷ってしまって。', 'ちょっとみちにまよってしまって']],
  p_hello: [['こんにちは！', 'こんにちは']],
  p_help: [['手伝いましょうか？', 'てつだいましょうか']],
  p_doing: [['何をしているんですか？', 'なにをしているんですか']],
  p_name: [['お名前は？', 'おなまえは']],
  p_drink: [['飲み物はいかがですか？', 'のみものはいかがですか']],
  p_guide: [['案内しますよ。ついて来てください。', 'あんないしますよ。ついてきてください']],
  p_dontKnow: [['すみません、わかりません。', 'すみません、わかりません']],
  p_bye: [['さようなら！', 'さようなら']],
  p_insist: [['本当に？遠慮しないでください。', 'ほんとうに？えんりょしないでください']],
};

const ZH: Table = {
  greet: [['你好。', 'nǐ hǎo'], ['嗯？有什么事吗？', 'ǹg? yǒu shénme shì ma?'], ['哦，你好啊！', 'ó, nǐ hǎo a!']],
  busy: [['不好意思，我赶时间！', 'bù hǎoyìsi, wǒ gǎn shíjiān!'], ['对不起，现在不太方便……', 'duìbuqǐ, xiànzài bú tài fāngbiàn…']],
  wary: [['……嗯？什么事？', 'ǹg? shénme shì?']],
  name: [['我叫{name}。', 'wǒ jiào {name}.'], ['我是{name}，很高兴认识你。', 'wǒ shì {name}, hěn gāoxìng rènshi nǐ.']],
  bye: [['再见！', 'zàijiàn!'], ['慢走。', 'màn zǒu.'], ['拜拜！', 'bàibài!']],
  again: [['哦，又见面了！', 'ó, yòu jiànmiàn le!'], ['很高兴又见到你。', 'hěn gāoxìng yòu jiàndào nǐ.']],
  accept: [['真的吗？太好了，谢谢你！', 'zhēn de ma? tài hǎo le, xièxie nǐ!'], ['哦，可以吗？谢谢！', 'ó, kěyǐ ma? xièxie!']],
  declineWary: [['不用了，谢谢。我没事。', 'bú yòng le, xièxie. wǒ méi shì.']],
  declineProud: [['谢谢，不过我自己可以。', 'xièxie, búguò wǒ zìjǐ kěyǐ.']],
  declineHurry: [['谢谢，不过我赶时间！', 'xièxie, búguò wǒ gǎn shíjiān!']],
  thanks: [['太感谢你了！', 'tài gǎnxiè nǐ le!'], ['谢谢，你真好。', 'xièxie, nǐ zhēn hǎo.']],
  drinkYes: [['给我的？谢谢，我正好渴了！', 'gěi wǒ de? xièxie, wǒ zhènghǎo kě le!']],
  drinkNo: [['不用了，谢谢。', 'bú yòng le, xièxie.']],
  lostAsk: [['请问，{place}在哪儿？', 'qǐngwèn, {place} zài nǎr?']],
  lostFollow: [['真的吗？谢谢，我跟着你。', 'zhēn de ma? xièxie, wǒ gēnzhe nǐ.']],
  lostThanks: [['到了！太谢谢你了！', 'dào le! tài xièxie nǐ le!']],
  lostGiveUp: [['算了，我自己找吧。', 'suàn le, wǒ zìjǐ zhǎo ba.']],
  dontKnowReply: [['这样啊……还是谢谢你。', 'zhèyàng a… háishi xièxie nǐ.']],
  heavy: [['唉，好重……', 'āi, hǎo zhòng…'], ['呼……再坚持一下。', 'hū… zài jiānchí yíxià.']],
  lost: [['嗯……在哪儿呢？', 'ǹg… zài nǎr ne?'], ['是哪边来着……', 'shì nǎ biān láizhe…']],
  spill: [['哎呀！', 'āiyā!'], ['啊，我的东西……', 'a, wǒ de dōngxi…']],
  nod: [['早上好。', 'zǎoshang hǎo.'], ['不好意思。', 'bù hǎoyìsi.']],
  phone: [
    ['喂？对，是我。', 'wéi? duì, shì wǒ.'],
    ['我现在就过去。', 'wǒ xiànzài jiù guòqù.'],
    ['我大概晚十分钟，不好意思。', 'wǒ dàgài wǎn shí fēnzhōng, bù hǎoyìsi.'],
    ['我们在车站见吧？', 'wǒmen zài chēzhàn jiàn ba?'],
    ['回家的时候要买牛奶吗？', 'huí jiā de shíhou yào mǎi niúnǎi ma?'],
    ['真的吗？太好了！', 'zhēn de ma? tài hǎo le!'],
    ['不会吧！', 'bú huì ba!'],
    ['好好好，我知道了。', 'hǎo hǎo hǎo, wǒ zhīdào le.'],
    ['会议几点开始？', 'huìyì jǐ diǎn kāishǐ?'],
    ['好，待会儿见，拜拜！', 'hǎo, dāihuìr jiàn, bàibài!'],
  ],
  pairs: [
    ['今天天气真好。', 'jīntiān tiānqì zhēn hǎo.'], ['是啊，挺暖和的。', 'shì a, tǐng nuǎnhuo de.'],
    ['吃什么？', 'chī shénme?'], ['吃面怎么样？', 'chī miàn zěnmeyàng?'],
    ['你看新闻了吗？', 'nǐ kàn xīnwén le ma?'], ['没有，怎么了？', 'méiyǒu, zěnme le?'],
    ['周末你干什么？', 'zhōumò nǐ gàn shénme?'], ['我去看电影。', 'wǒ qù kàn diànyǐng.'],
    ['今天真是漫长的一天！', 'jīntiān zhēn shì màncháng de yì tiān!'], ['是啊。去喝杯咖啡吧。', 'shì a. qù hē bēi kāfēi ba.'],
    ['那家店是新开的吧？', 'nà jiā diàn shì xīn kāi de ba?'], ['待会儿进去看看吧。', 'dāihuìr jìnqù kànkan ba.'],
  ],
  child: [
    ['我想吃冰淇淋！', 'wǒ xiǎng chī bīngqílín!'], ['吃完午饭再说。', 'chī wán wǔfàn zài shuō.'],
    ['还没到吗？', 'hái méi dào ma?'], ['快到了。', 'kuài dào le.'],
    ['看，小狗！', 'kàn, xiǎo gǒu!'], ['别乱跑哦。', 'bié luàn pǎo o.'],
  ],
  items: [['苹果', 'píngguǒ'], ['面包', 'miànbāo'], ['牛奶', 'niúnǎi'], ['鸡蛋', 'jīdàn'], ['橘子', 'júzi'], ['西红柿', 'xīhóngshì']],
  doing_home: [['我正要回家。', 'wǒ zhèng yào huí jiā.']],
  doing_work: [['我去上班。', 'wǒ qù shàngbān.']],
  doing_school: [['我去上课。', 'wǒ qù shàngkè.']],
  doing_thirst: [['我去买点喝的。', 'wǒ qù mǎi diǎn hē de.']],
  doing_hunger: [['我去吃点东西。', 'wǒ qù chī diǎn dōngxi.']],
  doing_rest: [['我在休息一下。', 'wǒ zài xiūxi yíxià.']],
  doing_shop: [['我在买东西。', 'wǒ zài mǎi dōngxi.']],
  doing_social: [['我在和朋友逛街。', 'wǒ zài hé péngyou guàngjiē.']],
  doing_dog: [['我在遛狗。', 'wǒ zài liù gǒu.']],
  doing_deliver: [['我在送快递。', 'wǒ zài sòng kuàidì.']],
  doing_sightsee: [['我在旅游观光。', 'wǒ zài lǚyóu guānguāng.']],
  doing_jog: [['我在跑步。', 'wǒ zài pǎobù.']],
  doing_sweep: [['我在打扫街道。', 'wǒ zài dǎsǎo jiēdào.']],
  doing_bus: [['我在等公交车。', 'wǒ zài děng gōngjiāochē.']],
  doing_car: [['我在把行李箱搬到车上。', 'wǒ zài bǎ xínglixiāng bān dào chē shang.']],
  doing_pickup: [['我的东西掉了……', 'wǒ de dōngxi diào le…']],
  doing_lost: [['我有点迷路了。', 'wǒ yǒudiǎn mílù le.']],
  p_hello: [['你好！', 'nǐ hǎo!']],
  p_help: [['需要帮忙吗？', 'xūyào bāngmáng ma?']],
  p_doing: [['你在做什么？', 'nǐ zài zuò shénme?']],
  p_name: [['你叫什么名字？', 'nǐ jiào shénme míngzi?']],
  p_drink: [['要喝点东西吗？', 'yào hē diǎn dōngxi ma?']],
  p_guide: [['我带你去吧，跟我来。', 'wǒ dài nǐ qù ba, gēn wǒ lái.']],
  p_dontKnow: [['不好意思，我不知道。', 'bù hǎoyìsi, wǒ bù zhīdào.']],
  p_bye: [['再见！', 'zàijiàn!']],
  p_insist: [['真的吗？别客气。', 'zhēn de ma? bié kèqi.']],
};

const KO: Table = {
  greet: ['안녕하세요.', '네? 무슨 일이세요?', '아, 안녕하세요!'],
  busy: ['죄송해요, 제가 좀 바빠서요!', '미안해요, 지금은 좀…'],
  wary: ['…네? 무슨 일이죠?'],
  name: ['제 이름은 {name}입니다.', '저는 {name}입니다. 반가워요.'],
  bye: ['또 봐요!', '조심히 가세요.', '안녕히 가세요!'],
  again: ['아, 또 만났네요!', '다시 만나서 반가워요.'],
  accept: ['정말요? 큰 도움이 돼요. 감사합니다!', '아, 그래 주실래요? 고마워요!'],
  declineWary: ['아니요, 괜찮습니다.'],
  declineProud: ['고맙지만 혼자 할 수 있어요.'],
  declineHurry: ['고맙지만 제가 좀 바빠서요!'],
  thanks: ['정말 감사합니다!', '고마워요, 정말 친절하시네요.'],
  drinkYes: ['저한테요? 고마워요, 목이 말랐거든요!'],
  drinkNo: ['아니요, 괜찮아요. 고마워요.'],
  lostAsk: ['실례합니다, {place} 어디예요?'],
  lostFollow: ['정말요? 고마워요, 따라갈게요.'],
  lostThanks: ['도착했네요! 정말 고마워요!'],
  lostGiveUp: ['됐어요, 제가 찾아볼게요.'],
  dontKnowReply: ['그렇군요… 그래도 고마워요.'],
  heavy: ['으, 무거워…', '휴… 조금만 더.'],
  lost: ['음… 어디지?', '어느 쪽이었더라…'],
  spill: ['아이고!', '아, 내 장바구니…'],
  nod: ['좋은 아침이에요.', '실례합니다.'],
  phone: ['여보세요? 응, 나야.', '지금 가고 있어.', '10분 정도 늦을 것 같아. 미안.', '역에서 만날까?', '집에 갈 때 우유 사 갈까?', '진짜? 잘됐다!', '말도 안 돼!', '응응, 알았어.', '회의 몇 시에 시작해?', '그래, 이따 봐. 안녕!'],
  pairs: ['오늘 날씨 좋다.', '응, 따뜻하네.', '뭐 먹을까?', '국수 어때?', '뉴스 봤어?', '아니, 무슨 일 있었어?', '주말에 뭐 해?', '영화 보러 가.', '오늘 하루 정말 길었다!', '그러게. 커피 마시러 가자.', '저 가게 새로 생겼지?', '이따 들어가 보자.'],
  child: ['아이스크림 먹고 싶어!', '점심 먹고 나서.', '아직 멀었어?', '거의 다 왔어.', '봐, 강아지다!', '뛰어가지 마.'],
  items: ['사과', '빵', '우유', '달걀', '귤', '토마토'],
  doing_home: ['집에 가는 길이에요.'],
  doing_work: ['일하러 가는 길이에요.'],
  doing_school: ['수업 들으러 가요.'],
  doing_thirst: ['마실 것 좀 사러 가요.'],
  doing_hunger: ['뭐 좀 먹으러 가요.'],
  doing_rest: ['잠깐 쉬고 있어요.'],
  doing_shop: ['장 보고 있어요.'],
  doing_social: ['친구랑 놀고 있어요.'],
  doing_dog: ['강아지 산책 중이에요.'],
  doing_deliver: ['택배 배달 중이에요.'],
  doing_sightsee: ['관광하고 있어요.'],
  doing_jog: ['조깅 중이에요.'],
  doing_sweep: ['길을 청소하고 있어요.'],
  doing_bus: ['버스를 기다리고 있어요.'],
  doing_car: ['여행 가방을 차까지 옮기고 있어요.'],
  doing_pickup: ['장 본 걸 떨어뜨려서요…'],
  doing_lost: ['길을 좀 잃었어요.'],
  p_hello: ['안녕하세요!'],
  p_help: ['도와드릴까요?'],
  p_doing: ['뭐 하고 계세요?'],
  p_name: ['성함이 어떻게 되세요?'],
  p_drink: ['음료수 드실래요?'],
  p_guide: ['제가 안내해 드릴게요. 따라오세요.'],
  p_dontKnow: ['죄송해요, 잘 모르겠어요.'],
  p_bye: ['안녕히 계세요!'],
  p_insist: ['정말요? 사양하지 마세요.'],
};

const ES: Table = {
  greet: ['Hola.', '¿Sí? ¿Le puedo ayudar?', '¡Ah, hola!'],
  busy: ['¡Perdón, tengo prisa!', 'Lo siento, ahora no puedo…'],
  wary: ['…¿Sí? ¿Qué pasa?'],
  name: ['Soy {name}.', 'Me llamo {name}. Mucho gusto.'],
  bye: ['¡Hasta luego!', 'Cuídese.', '¡Adiós!'],
  again: ['¡Anda, nos volvemos a ver!', 'Me alegra verle de nuevo.'],
  accept: ['¿De verdad? Me ayudaría mucho. ¡Gracias!', '¿En serio? ¡Gracias!'],
  declineWary: ['No, gracias. Estoy bien.'],
  declineProud: ['Gracias, pero puedo hacerlo sin ayuda.'],
  declineHurry: ['¡Gracias, pero tengo prisa!'],
  thanks: ['¡Muchísimas gracias!', 'Gracias, es muy amable.'],
  drinkYes: ['¿Para mí? ¡Gracias, tenía sed!'],
  drinkNo: ['No, gracias, estoy bien.'],
  lostAsk: ['Perdone, ¿dónde está {place}?'],
  lostFollow: ['¿De verdad? Gracias, le sigo.'],
  lostThanks: ['¡Ya llegamos! ¡Muchísimas gracias!'],
  lostGiveUp: ['Déjelo, ya lo busco yo.'],
  dontKnowReply: ['Ya veo… gracias de todos modos.'],
  heavy: ['Uf, cuánto pesa…', 'Ya casi… un poco más.'],
  lost: ['Mmm… ¿dónde estará?', '¿Por dónde era…?'],
  spill: ['¡Ay, no!', 'Ay, mi compra…'],
  nod: ['Buenos días.', 'Perdón.'],
  phone: ['¿Sí? Sí, soy yo.', 'Ya voy de camino.', 'Llegaré unos diez minutos tarde, perdona.', '¿Quedamos en la estación?', '¿Compro leche de camino a casa?', '¿En serio? ¡Qué bien!', '¡No me digas!', 'Sí, sí, entendido.', '¿A qué hora empieza la reunión?', 'Vale, hasta luego. ¡Adiós!'],
  pairs: ['Qué buen día hace hoy, ¿verdad?', 'Sí, hace calorcito.', '¿Qué comemos?', '¿Qué tal unos fideos?', '¿Has visto las noticias?', 'No, ¿qué ha pasado?', '¿Qué haces este fin de semana?', 'Voy a ver una peli.', '¡Qué día tan largo!', 'De verdad. Vamos a tomar un café.', 'Esa tienda es nueva, ¿no?', 'Luego entramos a mirar.'],
  child: ['¡Quiero un helado!', 'Después de comer.', '¿Falta mucho?', 'Ya casi estamos.', '¡Mira, un perrito!', 'No te alejes.'],
  items: ['manzana', 'pan', 'leche', 'huevos', 'naranja', 'tomate'],
  doing_home: ['Voy a casa.'],
  doing_work: ['Voy al trabajo.'],
  doing_school: ['Voy a clase.'],
  doing_thirst: ['Voy a comprar algo de beber.'],
  doing_hunger: ['Voy a comer algo.'],
  doing_rest: ['Estoy descansando un poco.'],
  doing_shop: ['Estoy haciendo la compra.'],
  doing_social: ['Estoy dando un paseo con un amigo.'],
  doing_dog: ['Estoy paseando al perro.'],
  doing_deliver: ['Estoy repartiendo un paquete.'],
  doing_sightsee: ['Estoy haciendo turismo.'],
  doing_jog: ['Estoy corriendo un rato.'],
  doing_sweep: ['Estoy limpiando la calle.'],
  doing_bus: ['Estoy esperando el autobús.'],
  doing_car: ['Estoy llevando las maletas al coche.'],
  doing_pickup: ['Se me ha caído la compra…'],
  doing_lost: ['Me he perdido un poco.'],
  p_hello: ['¡Hola!'],
  p_help: ['¿Le ayudo?'],
  p_doing: ['¿Qué está haciendo?'],
  p_name: ['¿Cómo se llama?'],
  p_drink: ['¿Quiere algo de beber?'],
  p_guide: ['Le enseño el camino. Sígame.'],
  p_dontKnow: ['Lo siento, no lo sé.'],
  p_bye: ['¡Adiós!'],
  p_insist: ['¿Seguro? No es ninguna molestia.'],
};

const FR: Table = {
  greet: ['Bonjour.', 'Oui ? Je peux vous aider ?', 'Ah, salut !'],
  busy: ['Pardon, je n’ai pas le temps !', 'Excusez-moi, pas maintenant…'],
  wary: ['… Oui ? Qu’est-ce qu’il y a ?'],
  name: ['Moi, c’est {name}.', 'Je m’appelle {name}. C’est un plaisir.'],
  bye: ['À plus !', 'Prenez soin de vous.', 'Au revoir !'],
  again: ['Oh, on se revoit !', 'Ça me fait plaisir de vous revoir.'],
  accept: ['Vraiment ? Ça m’aiderait beaucoup. Merci !', 'Oh, c’est vrai ? Merci !'],
  declineWary: ['Non merci, ça va.'],
  declineProud: ['Merci, mais je peux me débrouiller.'],
  declineHurry: ['Merci, mais je n’ai pas le temps !'],
  thanks: ['Merci beaucoup !', 'Merci, c’est très gentil.'],
  drinkYes: ['Pour moi ? Merci, j’avais soif !'],
  drinkNo: ['Non merci, ça va.'],
  lostAsk: ['Excusez-moi, où est {place} ?'],
  lostFollow: ['Vraiment ? Merci, je vous suis.'],
  lostThanks: ['On y est ! Merci mille fois !'],
  lostGiveUp: ['Laissez, je vais chercher moi-même.'],
  dontKnowReply: ['Je vois… merci quand même.'],
  heavy: ['Pff, c’est lourd…', 'Ouf… encore un peu.'],
  lost: ['Hmm… où est-ce que c’est ?', 'C’était par où, déjà…'],
  spill: ['Oh non !', 'Ah, mes courses…'],
  nod: ['Bonjour.', 'Pardon.'],
  phone: ['Allô ? Oui, c’est moi.', 'Je suis en route.', 'J’aurai dix minutes de retard, pardon.', 'On se retrouve à la gare ?', 'Je prends du lait en rentrant ?', 'C’est vrai ? Super !', 'Non, c’est pas vrai !', 'Oui, oui, j’ai compris.', 'La réunion commence à quelle heure ?', 'D’accord, à plus tard. Salut !'],
  pairs: ['Il fait beau aujourd’hui, hein ?', 'Oui, il fait doux.', 'On mange quoi ?', 'Des nouilles, ça te dit ?', 'Tu as vu les infos ?', 'Non, qu’est-ce qui s’est passé ?', 'Tu fais quoi ce week-end ?', 'Je vais voir un film.', 'Quelle longue journée !', 'C’est vrai. Allons prendre un café.', 'Ce magasin est nouveau, non ?', 'On y entre tout à l’heure.'],
  child: ['Je veux une glace !', 'Après le déjeuner.', 'On est bientôt arrivés ?', 'Presque.', 'Regarde, un chien !', 'Ne t’éloigne pas.'],
  items: ['pomme', 'pain', 'lait', 'œufs', 'orange', 'tomate'],
  doing_home: ['Je rentre à la maison.'],
  doing_work: ['Je vais au travail.'],
  doing_school: ['Je vais en cours.'],
  doing_thirst: ['Je vais acheter quelque chose à boire.'],
  doing_hunger: ['Je vais manger un morceau.'],
  doing_rest: ['Je me repose un peu.'],
  doing_shop: ['Je fais des courses.'],
  doing_social: ['Je me promène avec un ami.'],
  doing_dog: ['Je promène mon chien.'],
  doing_deliver: ['Je livre un colis.'],
  doing_sightsee: ['Je visite la ville.'],
  doing_jog: ['Je fais un petit footing.'],
  doing_sweep: ['Je nettoie la rue.'],
  doing_bus: ['J’attends le bus.'],
  doing_car: ['J’emmène mes valises à la voiture.'],
  doing_pickup: ['J’ai fait tomber mes courses…'],
  doing_lost: ['Je ne trouve pas mon chemin.'],
  p_hello: ['Bonjour !'],
  p_help: ['Je peux vous aider ?'],
  p_doing: ['Qu’est-ce que vous faites ?'],
  p_name: ['Comment vous appelez-vous ?'],
  p_drink: ['Vous voulez quelque chose à boire ?'],
  p_guide: ['Je vous montre le chemin. Suivez-moi.'],
  p_dontKnow: ['Pardon, je ne sais pas.'],
  p_bye: ['Au revoir !'],
  p_insist: ['Vraiment ? Ça ne me dérange pas du tout.'],
};

const DE: Table = {
  greet: ['Hallo.', 'Ja? Kann ich helfen?', 'Ach, hallo!'],
  busy: ['Entschuldigung, ich habe es eilig!', 'Tut mir leid, gerade nicht…'],
  wary: ['… Ja? Was gibt’s?'],
  name: ['Ich bin {name}.', 'Ich heiße {name}. Freut mich.'],
  bye: ['Bis dann!', 'Passen Sie auf sich auf.', 'Tschüss!'],
  again: ['Oh, wir sehen uns wieder!', 'Schön, Sie wiederzusehen.'],
  accept: ['Wirklich? Das hilft mir sehr. Danke!', 'Oh, echt? Danke!'],
  declineWary: ['Nein, danke. Es geht schon.'],
  declineProud: ['Danke, aber ich schaffe das allein.'],
  declineHurry: ['Danke, aber ich habe es eilig!'],
  thanks: ['Vielen, vielen Dank!', 'Danke, das ist sehr nett von Ihnen.'],
  drinkYes: ['Für mich? Danke, ich hatte Durst!'],
  drinkNo: ['Nein danke, alles gut.'],
  lostAsk: ['Entschuldigung, wo ist {place}?'],
  lostFollow: ['Wirklich? Danke, ich folge Ihnen.'],
  lostThanks: ['Wir sind da! Tausend Dank!'],
  lostGiveUp: ['Schon gut, ich suche selbst.'],
  dontKnowReply: ['Ach so… trotzdem danke.'],
  heavy: ['Uff, ist das schwer…', 'Puh… nur noch ein Stück.'],
  lost: ['Hmm… wo ist das nur?', 'Wo ging’s nochmal lang…'],
  spill: ['Oh nein!', 'Ach, mein Einkauf…'],
  nod: ['Guten Morgen.', 'Entschuldigung.'],
  phone: ['Hallo? Ja, ich bin’s.', 'Ich bin schon unterwegs.', 'Ich komme etwa zehn Minuten später, sorry.', 'Treffen wir uns am Bahnhof?', 'Soll ich auf dem Heimweg Milch kaufen?', 'Echt? Super!', 'Nein, im Ernst?', 'Ja, ja, verstanden.', 'Wann fängt das Meeting an?', 'Okay, bis später. Tschüss!'],
  pairs: ['Schönes Wetter heute, oder?', 'Ja, richtig warm.', 'Was essen wir?', 'Wie wär’s mit Nudeln?', 'Hast du die Nachrichten gesehen?', 'Nein, was ist passiert?', 'Was machst du am Wochenende?', 'Ich gehe ins Kino.', 'Was für ein langer Tag!', 'Echt. Lass uns einen Kaffee trinken.', 'Der Laden ist neu, oder?', 'Lass uns nachher reingehen.'],
  child: ['Ich will ein Eis!', 'Nach dem Mittagessen.', 'Sind wir bald da?', 'Fast.', 'Guck mal, ein Hund!', 'Lauf nicht weg.'],
  items: ['Apfel', 'Brot', 'Milch', 'Eier', 'Orange', 'Tomate'],
  doing_home: ['Ich gehe nach Hause.'],
  doing_work: ['Ich gehe zur Arbeit.'],
  doing_school: ['Ich gehe zum Unterricht.'],
  doing_thirst: ['Ich hole mir etwas zu trinken.'],
  doing_hunger: ['Ich gehe etwas essen.'],
  doing_rest: ['Ich ruhe mich ein bisschen aus.'],
  doing_shop: ['Ich gehe einkaufen.'],
  doing_social: ['Ich bin mit einem Freund unterwegs.'],
  doing_dog: ['Ich gehe mit meinem Hund spazieren.'],
  doing_deliver: ['Ich liefere ein Paket aus.'],
  doing_sightsee: ['Ich besichtige die Stadt.'],
  doing_jog: ['Ich gehe joggen.'],
  doing_sweep: ['Ich mache die Straße sauber.'],
  doing_bus: ['Ich warte auf den Bus.'],
  doing_car: ['Ich bringe meine Koffer zum Auto.'],
  doing_pickup: ['Mir ist der Einkauf runtergefallen…'],
  doing_lost: ['Ich habe mich ein bisschen verlaufen.'],
  p_hello: ['Hallo!'],
  p_help: ['Kann ich Ihnen helfen?'],
  p_doing: ['Was machen Sie gerade?'],
  p_name: ['Wie heißen Sie?'],
  p_drink: ['Möchten Sie etwas trinken?'],
  p_guide: ['Ich zeige Ihnen den Weg. Folgen Sie mir.'],
  p_dontKnow: ['Tut mir leid, das weiß ich nicht.'],
  p_bye: ['Auf Wiedersehen!'],
  p_insist: ['Sind Sie sicher? Das macht mir nichts aus.'],
};

export const TABLES: Record<string, Table> = { en: EN, ja: JA, zh: ZH, ko: KO, es: ES, fr: FR, de: DE };

/** Is there a city's worth of lines in this language? */
export const speaksLanguage = (language: string) => language in TABLES && language !== 'en';

/** How many lines a group has (the same in every language). */
export const count = (group: Group) => EN[group].length;

export interface Slots {
  name?: Phrase;
  place?: Phrase;
}

/** The `index`th line of a group, in the language (English if there are none), with its meaning. Pure. */
export function line(language: string, group: Group, index: number, slots: Slots = {}): Phrase {
  const table = TABLES[language] ?? EN;
  const lines = table[group];
  const k = ((index % lines.length) + lines.length) % lines.length;
  const raw = lines[k];
  const [said, reading] = typeof raw === 'string' ? [raw, undefined] : raw;
  const fill = (text: string, use: 'say' | 'reading' | 'meaning') =>
    text.replace(/\{(name|place)\}/g, (_, key: 'name' | 'place') => {
      const slot = slots[key];
      if (!slot) return '';
      return use === 'reading' ? (slot.reading ?? slot.say) : use === 'meaning' ? slot.meaning || slot.say : slot.say;
    });
  const meaning = fill(EN[group][k] as string, 'meaning');
  return { say: fill(said, 'say'), reading: reading ? fill(reading, 'reading') : undefined, meaning };
}
