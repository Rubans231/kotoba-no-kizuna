import { describe, expect, it } from 'vitest';
import { makePersona } from './persona';
import { STRANGER, choicesFor, nameReply, opening, personPrompt, readReply, remember } from './talk';
import type { Person } from './town';

const someone = (over: Partial<Person> = {}): Person =>
  ({
    persona: makePersona(3, 4, 'ja', 'office'),
    x: 0, z: 0, turn: 0, speed: 0, activity: 'walk', route: [], leg: 0, errand: null, until: 0,
    needs: { thirst: 0, hunger: 0, rest: 0, social: 0, shop: 0, duty: 0, home: 0 },
    home: null as never, work: null, leader: null, follower: null, following: null, heldUntil: 0, situation: null,
    phoneUntil: 0, nextLine: 0, chat: 0, off: 0, crossing: false, noddedAt: 0, pace: 1,
    ...over,
  }) as Person;

describe('talking to people', () => {
  it('offers help first to someone struggling, and to insist once they said no', () => {
    const car = { id: 1, kind: 'parking' as const, x: 0, z: 0, face: 0, at: { block: 0, s: 0 } };
    const struggling = someone({ situation: { kind: 'luggage', car, help: 'none', asked: 0, nextRest: 0, waitingSince: null } });
    expect(choicesFor(struggling, STRANGER, { hasDrink: false, greeted: false })[0]).toBe('help');
    const declined = someone({ situation: { kind: 'luggage', car, help: 'declined', asked: 1, nextRest: 0, waitingSince: null } });
    expect(choicesFor(declined, STRANGER, { hasDrink: true, greeted: true })).toEqual(['insist', 'drink', 'doing', 'name', 'bye']);
    expect(choicesFor(someone(), { ...STRANGER, knowName: true }, { hasDrink: false, greeted: true })).toEqual(['doing', 'bye']);
  });

  it('opens by asking the way when lost, and is glad to see a friend again', () => {
    const goal = { id: 2, kind: 'shop' as const, x: 0, z: 0, face: 0, at: { block: 0, s: 0 }, word: '本屋' };
    const lost = someone({ situation: { kind: 'lost', goal, asked: 0, declined: false, guided: false, giveUpAt: 0 } });
    expect(opening('ja', lost, STRANGER, { say: '本屋', reading: 'ほんや', meaning: 'bookshop' }).phrase.say).toBe('すみません、本屋はどこですか？');
    const friend = remember(STRANGER, { met: true, fondness: 2 });
    expect(opening('en', someone(), friend, null).phrase.meaning).toMatch(/again/);
  });

  it('says their name in the language, and its meaning in Latin letters', () => {
    const p = makePersona(3, 4, 'ja', 'office');
    const said = nameReply('ja', p);
    expect(said.say).toContain(p.name.say);
    expect(said.meaning).toContain(p.name.latin);
  });

  it('reads back what the model says, and ignores what it made up', () => {
    expect(readReply({ say: 'いいですよ！', reading: 'いいですよ', meaning: 'Sure!', action: 'follow', feeling: 'warmer', note: 'asked me to come along' })).toEqual({
      phrase: { say: 'いいですよ！', reading: 'いいですよ', meaning: 'Sure!' },
      action: 'follow',
      place: null,
      feeling: 1,
      note: 'asked me to come along',
    });
    // "go" needs somewhere to go; an unknown action is none.
    expect(readReply({ say: 'Vale', action: 'go', place: 'the moon' })?.action).toBe('none');
    expect(readReply({ say: 'Vale', action: 'go', place: 'home' })?.place).toBe('door');
    expect(readReply({ say: 'Ok', action: 'dance' })?.action).toBe('none');
    expect(readReply({ meaning: 'no words' })).toBeNull();
  });

  it('tells the model who they are, what they are doing and in what language to answer', () => {
    const p = makePersona(3, 4, 'ja', 'office');
    const prompt = personPrompt({ persona: p, memory: STRANGER, doing: 'doing_car', goal: null, languageName: 'Japanese', english: false, subject: 'Japanese', words: ['駅'], placeName: null });
    expect(prompt).toContain(p.name.latin);
    expect(prompt).toContain('suitcases');
    expect(prompt).toContain('ONLY in Japanese');
    expect(prompt).toContain('hiragana');
    expect(prompt).toContain('駅');
  });

  it('remembers a little, and not forever', () => {
    let m = STRANGER;
    for (let k = 0; k < 8; k++) m = remember(m, { fondness: 1, note: `n${k}` });
    expect(m.fondness).toBe(3);
    expect(m.notes).toEqual(['n3', 'n4', 'n5', 'n6', 'n7']);
  });
});
