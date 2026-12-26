import { describe, expect, it } from 'vitest';
import { busyAt, busyWith, cabFare, callPrompt, companionContacts, kerbNear, messagesFor, phoneLine, picksUp, readCall, townContacts } from './phone';
import { ROAD, STREETS } from './plan';
import { STRANGER } from './people/talk';
import { keepSpot, keptSpot } from './spot';

describe('the cab', () => {
  it('costs a flag fall and more the further it goes', () => {
    expect(cabFare({ x: 0, z: 0 }, { x: 0, z: 0 })).toBe(4);
    expect(cabFare({ x: 0, z: 0 }, { x: 300, z: 0 })).toBe(9);
    expect(cabFare({ x: 0, z: 0 }, { x: 300, z: 400 })).toBeGreaterThan(cabFare({ x: 0, z: 0 }, { x: 300, z: 0 }));
  });

  it('pulls up at the kerb on the player’s side, with the traffic, clear of the crossings', () => {
    // Beside a street from north to south, east of it.
    const east = kerbNear(STREETS[3] + 9, 20);
    expect(east.x).toBeCloseTo(STREETS[3] + ROAD / 2 - 0.85);
    expect(east.turn).toBeCloseTo(Math.PI);
    expect(Math.abs(east.z - STREETS.reduce((b, s) => (Math.abs(s - 20) < Math.abs(b - 20) ? s : b)))).toBeGreaterThanOrEqual(15);
    const west = kerbNear(STREETS[3] - 9, 20);
    expect(west.x).toBeLessThan(STREETS[3]);
    expect(west.turn).toBe(0);
    // Beside a street from east to west, south of it.
    const south = kerbNear(10, STREETS[4] + 8);
    expect(south.z).toBeCloseTo(STREETS[4] + ROAD / 2 - 0.85);
    expect(south.turn).toBeCloseTo(Math.PI / 2);
    // At a crossing: moved out of it.
    const crossing = kerbNear(STREETS[2] + 1, STREETS[2] + 9);
    expect(Math.min(Math.abs(crossing.x - STREETS[2]), Math.abs(crossing.z - STREETS[2]))).toBeLessThan(ROAD / 2);
    expect(Math.max(Math.abs(crossing.x - STREETS[2]), Math.abs(crossing.z - STREETS[2]))).toBeGreaterThanOrEqual(15);
  });
});

describe('the contacts', () => {
  const people = [0, 1, 2, 3].map((i) => ({ persona: { name: { latin: `Person ${i}`, say: i === 1 ? '田中' : `Person ${i}` } } }));
  it('has the people who gave you their number, by name once you know it, the fondest first', () => {
    const memory = {
      0: { ...STRANGER, knowName: true, fondness: 2.5 },
      1: { ...STRANGER, knowName: true, fondness: 1.5, number: true },
      2: { ...STRANGER, knowName: false, fondness: 0, number: true },
      3: { ...STRANGER, knowName: true, fondness: 2.5, number: true },
    };
    const contacts = townContacts(memory, people, (p) => `someone called ${p.persona.name.latin.length}`);
    expect(contacts.map((c) => c.person)).toEqual([3, 1, 2]);
    expect(contacts[1]).toMatchObject({ key: 'p:1', kind: 'person', name: 'Person 1', native: '田中' });
    expect(contacts[0].native).toBeUndefined();
    // Their name not known yet: as they look.
    expect(contacts[2].name).toBe('Someone called 8');
    expect(companionContacts([{ instanceId: 'a', name: 'Aoi' }])).toEqual([{ key: 'c:a', kind: 'companion', name: 'Aoi', instance: 'a', fondness: 3 }]);
  });

  it('picks up more often when free and fond of you', () => {
    const rate = (busy: number, fond: number) => Array.from({ length: 100 }, (_, i) => picksUp(busy, fond, i / 100)).filter(Boolean).length;
    expect(rate(0, 2)).toBeGreaterThan(rate(0.9, 0));
    expect(rate(1, -3)).toBeGreaterThan(0);
    expect(rate(0, 3)).toBeLessThan(100);
    expect(busyWith('doing_work')).toBeGreaterThan(busyWith('doing_rest'));
    expect(busyAt(3)).toBeGreaterThan(busyAt(19));
  });

  it('texts a few each day, the same all day, in the language', () => {
    const contacts = Array.from({ length: 12 }, (_, i) => ({ key: `p:${i}`, kind: 'person' as const, name: `P${i}`, person: i, fondness: 2 }));
    const today = messagesFor(contacts, 20000, 'ja');
    expect(today.length).toBeGreaterThan(0);
    expect(today.length).toBeLessThanOrEqual(3);
    expect(messagesFor(contacts, 20000, 'ja')).toEqual(today);
    for (const m of today) expect(m.phrase.meaning).toMatch(/[A-Za-z]/);
    expect(messagesFor([], 20000, 'ja')).toEqual([]);
  });

  it('speaks on the phone in the language', () => {
    expect(phoneLine('ja', 'hello')).toEqual({ say: 'もしもし？', reading: undefined, meaning: 'Hello?' });
    expect(phoneLine('ja', 'text_coffee')).toMatchObject({ say: 'コーヒーでも飲まない？', meaning: 'Want to get coffee?' });
    expect(phoneLine('xx', 'bye')).toEqual({ say: 'Bye, see you!', meaning: 'Bye, see you!' });
  });
});

describe('a call with the language model', () => {
  it('asks for JSON in the language, on the phone or together', () => {
    const facts = { name: 'Aoi', about: 'Cheerful.', doing: 'reading at home', memory: '', languageName: 'Japanese', english: false, subject: 'Japanese', together: null };
    expect(callPrompt(facts)).toContain('calling you on the phone');
    expect(callPrompt(facts)).toContain('hiragana');
    expect(callPrompt({ ...facts, together: 'a café' })).toContain('together at a café');
  });

  it('reads the reply back', () => {
    expect(readCall({ say: 'いいよ', reading: 'いいよ', meaning: 'Sure', action: 'come' })).toEqual({ phrase: { say: 'いいよ', reading: undefined, meaning: 'Sure' }, action: 'come' });
    expect(readCall({ say: 'x', action: 'dance' })?.action).toBe('none');
    expect(readCall({ say: '' })).toBeNull();
    expect(readCall('nope')).toBeNull();
  });
});

describe('where the player left off', () => {
  it('is kept per subject and city, and only where one can stand', () => {
    const kept = keepSpot(undefined, 's1', { seed: 9, x: 10.123, z: -40, facing: 1.5 });
    expect(kept.s1).toEqual({ seed: 9, x: 10.12, z: -40, facing: 1.5 });
    expect(keptSpot(kept, 's1', 9)).toEqual(kept.s1);
    expect(keptSpot(kept, 's1', 10)).toBeNull();
    expect(keptSpot(kept, 's2', 9)).toBeNull();
    expect(keptSpot(kept, 's1', 9, () => false)).toBeNull();
    expect(keptSpot({ s1: { seed: 9, x: 1e6, z: 0, facing: 0 } }, 's1', 9)).toBeNull();
    expect(keptSpot({ s1: { seed: 9, x: Number.NaN, z: 0, facing: 0 } }, 's1', 9)).toBeNull();
    // Hardly moved: the same object, nothing to save.
    expect(keepSpot(kept, 's1', { seed: 9, x: 10.2, z: -40, facing: 1.5 })).toBe(kept);
    expect(keepSpot(kept, 's1', { seed: 9, x: 20, z: -40, facing: 1.5 })).not.toBe(kept);
  });
});
