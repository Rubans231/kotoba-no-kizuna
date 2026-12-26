import { describe, expect, it } from 'vitest';
import { advance, objective, questsFor, quizQuestion } from './quests';
import { counted, questLine } from './questLines';
import type { Quest, QuestEvent, QuestProgress } from './quests';
import { drinks, signPhrase, walkerLine } from './city/encounters';
import { random } from './random';

const DISTRICTS = [{ name: 'Central' }, { name: 'Keigo' }, { name: 'Counters' }, { name: 'Greetings' }];
const GIVERS = [
  { id: 'aoi', name: 'Aoi', district: 1 },
  { id: 'yui', name: 'Yui', district: 2 },
  { id: 'sora', name: 'Sora', district: 3 },
  { id: 'rin', name: 'Rin', district: 1 },
];

/** Plays events through a quest; the progress at the end and whether it was done. */
function play(quest: Quest, events: QuestEvent[]): { progress: QuestProgress; done: boolean } {
  let progress: QuestProgress = { id: quest.id, step: 0, count: 0 };
  let done = false;
  for (const event of events) ({ progress, done } = advance(quest, progress, event));
  return { progress, done };
}

describe('quests', () => {
  const quests = questsFor('subject_ja', DISTRICTS, GIVERS);

  it('one each, of four kinds, with stable ids', () => {
    expect(quests.map((q) => q.steps[0].kind)).toEqual(['buy', 'go', 'read', 'quiz']);
    expect(quests[0].id).toBe('subject_ja:aoi');
    expect(questsFor('subject_ja', DISTRICTS, GIVERS)).toEqual(quests);
  });

  it('she asks in the language of the subject, with its reading and meaning; in English for other subjects', () => {
    const ja = questsFor('subject_ja', DISTRICTS, GIVERS, 'ja');
    expect(ja[0].title).toEqual({ say: 'Aoiに飲み物を', reading: 'Aoiにのみものを', meaning: 'A drink for Aoi' });
    expect(ja[1].intro).toMatchObject({ say: expect.stringContaining('Greetingsに行って'), meaning: expect.stringContaining('Go to Greetings') });
    const zh = questsFor('subject_zh', DISTRICTS, GIVERS, 'zh');
    expect(zh[3].title).toEqual({ say: 'Rin的小测验', reading: 'Rin de xiǎo cèyàn', meaning: "Rin's quiz" });
    expect(questsFor('s', DISTRICTS, GIVERS, 'es')[2].title).toEqual({ say: 'Lee la calle', meaning: 'Read the street' });
    expect(quests[0].title).toEqual({ say: 'A drink for Aoi' });
    // A district named in kanji: no reading with kanji in it.
    expect(questsFor('s', [{ name: '中央' }, { name: '敬語' }], [{ id: 'a', name: 'Aoi', district: 0 }, { id: 'b', name: 'B', district: 0 }], 'ja')[1].title.reading).toBeUndefined();
  });

  it('a drink: bought, then given to her, not to someone else', () => {
    const [drink] = quests;
    expect(play(drink, [{ kind: 'gave', to: 'aoi' }]).progress.step).toBe(0);
    expect(play(drink, [{ kind: 'bought' }, { kind: 'gave', to: 'yui' }]).done).toBe(false);
    expect(play(drink, [{ kind: 'bought' }, { kind: 'gave', to: 'aoi' }]).done).toBe(true);
  });

  it('asking around: only people in the district count, then back to her', () => {
    const ask = quests[1];
    const there = (ask.steps[0] as { district: number }).district;
    expect(there).not.toBe(2);
    const halfway = play(ask, [{ kind: 'arrived', district: there }, { kind: 'asked', district: there }, { kind: 'asked', district: null }, { kind: 'asked', district: there }]);
    expect(halfway.progress).toMatchObject({ step: 1, count: 2 });
    expect(objective(ask, halfway.progress, DISTRICTS).text).toBe(`Talk to people in ${DISTRICTS[there].name} (2/3)`);
    const done = play(ask, [{ kind: 'arrived', district: there }, ...Array(3).fill({ kind: 'asked', district: there }), { kind: 'talked', to: 'yui' }]);
    expect(done.done).toBe(true);
  });

  it('a quiz counts only right answers', () => {
    const quiz = quests[3];
    const wrong = { kind: 'quizzed', to: 'rin', right: false } as const;
    const right = { kind: 'quizzed', to: 'rin', right: true } as const;
    expect(play(quiz, [right, wrong, right]).progress.count).toBe(2);
    expect(play(quiz, [right, wrong, right, right]).done).toBe(true);
  });

  it('says where to go', () => {
    expect(objective(quests[0], { id: quests[0].id, step: 0, count: 0 }, DISTRICTS)).toEqual({ text: 'Buy a drink at a vending machine', said: { say: 'Buy a drink at a vending machine' }, target: { nearest: 'vending' } });
    expect(objective(quests[0], { id: quests[0].id, step: 1, count: 0 }, DISTRICTS).target).toEqual({ person: 'aoi' });
    expect(objective(quests[2], { id: quests[2].id, step: 0, count: 1 }, DISTRICTS).text).toBe('Read shop signs (1/3)');
  });

  it('says what to do in the language being learned, with its reading and meaning, and the count', () => {
    const ja = questsFor('subject_ja', DISTRICTS, GIVERS, 'ja');
    expect(objective(ja[2], { id: ja[2].id, step: 0, count: 1 }, DISTRICTS, 'ja')).toMatchObject({
      text: 'Read shop signs (1/3)',
      said: { say: '店の看板を読む (1/3)', reading: 'みせのかんばんをよむ (1/3)', meaning: 'Read shop signs (1/3)' },
      target: null,
    });
    expect(objective(ja[1], { id: ja[1].id, step: 0, count: 0 }, DISTRICTS, 'zh').said).toEqual({ say: '去Greetings', reading: 'Qù Greetings', meaning: 'Go to Greetings' });
    expect(objective(ja[3], { id: ja[3].id, step: 1, count: 0 }, DISTRICTS, 'de').said).toEqual({ say: 'Fertig', meaning: 'Done' });
  });

  it('her menu and the offer are in the language too, the slots filled with their own reading and meaning', () => {
    const title = questLine('ja', 'title2');
    expect(questLine('ja', 'busy', { title, name: 'Aoi' })).toEqual({ say: '今はAoiの「町を読もう」の途中だよ。', reading: 'いまはAoiの「まちをよもう」のとちゅうだよ。', meaning: 'You are on “Read the street” for Aoi.' });
    expect(questLine('fr', 'reward', { xp: 60, shards: 15 })).toEqual({ say: 'Récompense : 60 XP · 15 éclats · un lien plus fort', meaning: 'Reward: 60 XP · 15 shards · a closer bond' });
    expect(questLine('ko', 'needAnything')).toEqual({ say: '뭐 필요한 거 있어?', meaning: 'Need anything?' });
    expect(questLine('', 'accept')).toEqual({ say: 'Accept' });
    expect(counted({ say: 'x', meaning: 'y' }, 2, 3)).toEqual({ say: 'x (2/3)', meaning: 'y (2/3)' });
  });

  it('every quest line has a kana reading in Japanese where it has kanji, and pinyin in Chinese', () => {
    const keys = ['title0', 'intro0', 'title1', 'intro1', 'title2', 'intro2', 'title3', 'intro3', 'thanks', 'didIt', 'objBuy', 'objGive', 'objGo', 'objAsk', 'objRead', 'objReturn', 'objQuiz', 'objDone', 'chatWith', 'needAnything', 'giveDrink', 'buyFirst', 'tellHow', 'quizMe', 'accept', 'notNow', 'reward', 'busy', 'helpedAlready', 'asks', 'right', 'notQuite', 'next', 'ok'] as const;
    for (const key of keys) {
      const ja = questLine('ja', key, { name: 'Aoi', place: 'Keigo', xp: 1, shards: 2, title: { say: 'クイズ' } });
      if (/\p{Script=Han}/u.test(ja.say)) expect(ja.reading, key).toMatch(/^[^\p{Script=Han}]+$/u);
      expect(ja.meaning, key).toBeTruthy();
      expect(questLine('zh', key, { name: 'Aoi' }).reading, key).toBeTruthy();
    }
  });

  it('asks a quiz question with the right answer among the choices', () => {
    const cards = [{ front: '猫', back: 'cat' }, { front: '犬', back: 'dog' }, { front: '鳥', back: 'bird' }, { front: '魚', back: 'fish' }, { front: '馬', back: 'horse' }];
    const q = quizQuestion(cards, random(3))!;
    expect(q.choices).toHaveLength(4);
    expect(cards.find((c) => c.front === q.front)?.back).toBe(q.choices[q.answer]);
    expect(quizQuestion([{ front: 'a', back: 'b' }], random(1))).toBeNull();
  });
});

describe('what the city says', () => {
  it('in the language, with its meaning; the same person says the same thing', () => {
    expect(walkerLine('ja', 7)).toEqual(walkerLine('ja', 7));
    expect(walkerLine('ja', 0)).toMatchObject({ say: 'こんにちは！', meaning: 'Hello!' });
    expect(walkerLine('xx', 1).say).toMatch(/[a-z]/i);
  });

  it('what signs mean, and the drinks in a machine', () => {
    expect(signPhrase('本屋', 'ja')).toEqual({ say: '本屋', reading: 'ほんや', meaning: 'bookshop' });
    expect(signPhrase('ZZZ', 'ja').meaning).toBe('a shop sign');
    expect(drinks('ja')[0]).toMatchObject({ say: 'お茶', meaning: 'green tea' });
    expect(drinks('xx')).toHaveLength(4);
  });
});
