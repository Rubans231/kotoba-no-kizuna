import { describe, expect, it } from 'vitest';
import { civicPlaces } from './civic';
import { commonName, fold, landmarkPhrase, mapPlaces, nameStreets, nearestOf, searchPlaces, streetAt, tallestTowers } from './names';
import { STREETS, generateCity } from './plan';
import { Streets } from './people/paths';
import { findPlaces } from './people/places';
import { signWords } from './styles';

const TOPICS = ['Greetings', 'Keigo', 'Counters', 'Verbs of giving'];
const setup = (seed: number, language = 'ja') => {
  const plan = generateCity({ seed, style: 'neon', names: TOPICS, title: 'Japanese' });
  const streets = new Streets(plan);
  const places = findPlaces(plan, streets, signWords('neon', language), language);
  const civic = civicPlaces(places, streets, language);
  return { plan, streets, places, civic, all: mapPlaces(plan, streets, places, civic, language) };
};

describe('the names of the streets', () => {
  it('names every street, none alike, in the language with its reading and meaning, the same for the same seed', () => {
    const streets = nameStreets(7, 'ja');
    expect(streets).toHaveLength(STREETS.length * 2);
    expect(new Set(streets.map((s) => s.name.say)).size).toBe(streets.length);
    for (const s of streets) {
      expect(s.name.say).toMatch(s.alongZ ? /大通り$/ : /[^大]通り$/);
      expect(s.name.reading).toMatch(/どおり$/);
      expect(s.name.meaning).toMatch(s.alongZ ? / Avenue$/ : / Street$/);
    }
    expect(nameStreets(7, 'ja')).toEqual(streets);
    expect(nameStreets(8, 'ja').map((s) => s.name.say)).not.toEqual(streets.map((s) => s.name.say));
  });

  it('speaks each language', () => {
    const es = nameStreets(3, 'es').map((s) => s.name.say);
    expect(es.every((s) => /^(Calle|Avenida) de/.test(s))).toBe(true);
    expect(es.some((s) => / de el /.test(s))).toBe(false);
    expect(nameStreets(3, 'de').every((s) => /(straße|allee)$/.test(s.name.say))).toBe(true);
    expect(nameStreets(3, 'fr').every((s) => /^(Rue|Avenue) (des|du|de)/.test(s.name.say))).toBe(true);
    expect(nameStreets(3, '').every((s) => s.name.say === s.name.meaning)).toBe(true);
  });

  it('knows which street a point is on', () => {
    const streets = nameStreets(1, 'en');
    expect(streetAt(streets, STREETS[2] + 3, 10)).toMatchObject({ alongZ: true, at: STREETS[2] });
    expect(streetAt(streets, 10, STREETS[5] - 9)).toMatchObject({ alongZ: false, at: STREETS[5] });
    // In the middle of a block: none.
    expect(streetAt(streets, 0, 0)).toBeNull();
  });
});

describe('the famous buildings and the map’s places', () => {
  it('names the tower in the middle, each landmark after its topic, the tallest towers and the civic places', () => {
    const { all, plan } = setup(5);
    const famous = all.filter((p) => p.famous);
    expect(famous.find((p) => p.kind === 'centre')?.name).toEqual({ say: '中央タワー', reading: 'ちゅうおうたわー', meaning: 'Central Tower' });
    const landmarks = famous.filter((p) => p.kind === 'landmark');
    expect(landmarks).toHaveLength(plan.districts.length - 1);
    expect(landmarks.map((l) => l.name.meaning).join(' ')).toContain('Keigo');
    const towers = famous.filter((p) => p.kind === 'tower');
    expect(towers.length).toBe(tallestTowers(plan).length);
    expect(towers.every((t) => t.name.say.endsWith('タワー') && t.name.meaning.endsWith(' Tower'))).toBe(true);
    expect(new Set(towers.map((t) => t.name.say)).size).toBe(towers.length);
    expect(famous.filter((p) => p.kind === 'station')).toHaveLength(4);
    expect(famous.some((p) => p.kind === 'hospital') && famous.some((p) => p.kind === 'police')).toBe(true);
    expect(setup(5).all).toEqual(all);
  });

  it('names a landmark in each language', () => {
    expect(landmarkPhrase('landmark_gate', '敬語', 'ja')).toEqual({ say: '敬語の門', reading: '敬語のもん', meaning: 'The 敬語 Gate' });
    expect(landmarkPhrase('landmark_clock', 'Keigo', '').say).toBe('The Keigo Clock Tower');
    expect(landmarkPhrase('landmark_arch', 'Histoire', 'fr').say).toBe('Arche d’Histoire');
  });

  it('has the shops under their signs, the stops, machines and parks, each with a door on the pavement', () => {
    const { all } = setup(5);
    for (const kind of ['cafe', 'stop', 'vending'] as const) expect(all.some((p) => p.kind === kind)).toBe(true);
    const cafe = all.find((p) => p.kind === 'cafe');
    expect(cafe?.name.meaning).toMatch(/caf|coffee|tea/i);
    for (const p of all) expect(Number.isFinite(p.door.x) && Number.isFinite(p.door.z)).toBe(true);
  });

  it('finds places by their name in the language, its reading, or in English', () => {
    const { all } = setup(5);
    expect(searchPlaces(all, 'central')[0].kind).toBe('centre');
    expect(searchPlaces(all, '病院')[0].kind).toBe('hospital');
    expect(searchPlaces(all, 'びょういん')[0].kind).toBe('hospital');
    expect(searchPlaces(all, 'hospital')[0].kind).toBe('hospital');
    expect(searchPlaces(all, 'station').filter((p) => p.kind === 'station')).toHaveLength(4);
    expect(searchPlaces(all, 'バス停')[0]).toMatchObject({ kind: 'stop', name: commonName('stop', 'ja') });
    expect(searchPlaces(all, 'bus stop')[0].kind).toBe('stop');
    expect(commonName('park', 'ja')).toEqual({ say: '公園', reading: 'こうえん', meaning: 'Park' });
    expect(commonName('park', 'xx')).toEqual({ say: 'Park', meaning: 'Park' });
    // Katakana typed as hiragana, and the other way round.
    expect(searchPlaces(all, 'たわー').length).toBeGreaterThan(0);
    expect(searchPlaces(all, 'keigo').some((p) => p.kind === 'landmark')).toBe(true);
    // The same shop sign is one result.
    const coffee = searchPlaces(all, 'coffee', 50);
    expect(new Set(coffee.map((p) => p.name.say)).size).toBe(coffee.length);
    expect(searchPlaces(all, '   ')).toEqual([]);
    expect(searchPlaces(all, 'zzzzqqq')).toEqual([]);
  });

  it('folds what is typed', () => {
    expect(fold('タワー')).toBe('たわー');
    expect(fold('Zhōngyāng Dàshà')).toBe('zhongyangdasha');
    expect(fold('Gare de l’Est')).toBe('garedelest');
  });

  it('finds the nearest of a kind', () => {
    const { all } = setup(5);
    const stop = nearestOf(all, 'stop', 0, 0);
    expect(stop?.kind).toBe('stop');
    const others = all.filter((p) => p.kind === 'stop');
    expect(others.every((p) => Math.hypot(p.x, p.z) >= Math.hypot(stop!.x, stop!.z))).toBe(true);
    expect(nearestOf([], 'stop', 0, 0)).toBeNull();
  });
});
