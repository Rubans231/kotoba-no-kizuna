import { describe, expect, it } from 'vitest';
import { makePersona } from './persona';
import { STRANGER, choicesFor, nameReply, opening, personPrompt, readReply, remember } from './talk';
import type { TalkContext } from './talk';

const nothing: TalkContext = { holding: null, strain: 0, lookingFor: false, greeted: false, wronged: false, hasDog: false, following: false };

describe('talking to people', () => {
  it('answers what they came to ask first', () => {
    expect(choicesFor({ request: { kind: 'carry', thing: 1 } }, STRANGER, nothing).slice(0, 2)).toEqual(['yes', 'no']);
    expect(choicesFor({ request: { kind: 'thing', want: 'can' } }, STRANGER, { ...nothing, holding: { kind: 'can', theirs: false, someoneElses: false } })[0]).toBe('give');
    expect(choicesFor({ request: { kind: 'back', thing: 1 } }, STRANGER, { ...nothing, holding: { kind: 'parcel', theirs: true, someoneElses: true } })[0]).toBe('giveBack');
    expect(choicesFor({ request: { kind: 'scold', why: 'littered' } }, STRANGER, nothing)).toContain('sorry');
    expect(choicesFor({ request: { kind: 'chat' } }, STRANGER, nothing)[0]).toBe('hello');
  });

  it('offers what fits what it sees: a hand with a heavy load, the way to someone lost, their dog', () => {
    expect(choicesFor({ request: null }, STRANGER, { ...nothing, strain: 1.3 })[0]).toBe('carry');
    expect(choicesFor({ request: null }, STRANGER, { ...nothing, lookingFor: true }).slice(0, 2)).toEqual(['guide', 'dontKnow']);
    expect(choicesFor({ request: null }, STRANGER, { ...nothing, hasDog: true })).toContain('dog');
    expect(choicesFor({ request: null }, { ...STRANGER, knowName: true }, { ...nothing, greeted: true })).toEqual(['doing', 'number', 'bye']);
    expect(choicesFor({ request: null }, { ...STRANGER, knowName: true, number: true }, { ...nothing, greeted: true, following: true })).toEqual(['part', 'doing', 'bye']);
  });

  it('opens as they would: busy, wary of a troublemaker, glad to see a friend', () => {
    const busy = makePersona(3, 4, 'ja', 'courier');
    busy.traits.hurry = 0.9;
    expect(opening('ja', { persona: busy, request: null, errandWhy: 'doing_deliver' }, 0, false).busy).toBe(true);
    const p = makePersona(3, 5, 'en', 'office');
    expect(opening('en', { persona: p, request: null }, -2.5, true).phrase.meaning).toMatch(/What is it/);
    expect(opening('en', { persona: p, request: null }, 2, true).phrase.meaning).toMatch(/again/);
  });

  it('says their name in the language, and its meaning in Latin letters', () => {
    const p = makePersona(3, 4, 'ja', 'office');
    const said = nameReply('ja', p);
    expect(said.say).toContain(p.name.say);
    expect(said.meaning).toContain(p.name.latin);
  });

  it('reads back what the model says, and ignores what it made up', () => {
    expect(readReply({ say: 'いいですよ！', reading: 'いいですよ', meaning: 'Sure!', action: 'give', feeling: 'warmer', note: 'gave them my drink' })?.action).toBe('give');
    expect(readReply({ say: 'Vale', action: 'go', place: 'the moon' })?.action).toBe('none');
    expect(readReply({ say: 'Vale', action: 'go', place: 'home' })?.place).toBe('door');
    expect(readReply({ say: 'Ok', action: 'dance' })?.action).toBe('none');
    expect(readReply({ meaning: 'no words' })).toBeNull();
  });

  it('tells the model who they are, what they hold, what they saw, and in what language to answer', () => {
    const p = makePersona(3, 4, 'ja', 'office');
    const prompt = personPrompt({ persona: p, memory: STRANGER, doing: 'doing_car', goal: null, languageName: 'Japanese', english: false, subject: 'Japanese', words: ['駅'], placeName: null, theyHold: ['suitcase'], playerHolds: 'drink', wants: 'you need a hand with your suitcases', recent: ['kicked the vending machine'] });
    expect(prompt).toContain(p.name.latin);
    expect(prompt).toContain('ONLY in Japanese');
    expect(prompt).toContain('hiragana');
    expect(prompt).toContain('kicked the vending machine');
    expect(prompt).toContain('The player holds: drink');
  });

  it('remembers a little, and not forever', () => {
    let m = STRANGER;
    for (let k = 0; k < 8; k++) m = remember(m, { fondness: 1, note: `n${k}` });
    expect(m.fondness).toBe(3);
    expect(m.notes).toEqual(['n3', 'n4', 'n5', 'n6', 'n7']);
  });
});
