import type { Phrase } from './encounters';
import { PITCH, RAIL } from './plan';
import type { Streets } from './people/paths';
import type { Place } from './people/places';

/**
 * The city's public buildings: the hospital, the police station and the
 * train stations under the elevated railway, named in the language. Picked
 * from the city's own doors and pavements, the same for the same city, so
 * that the map, the people and the player all mean the same places. Pure.
 */

export type CivicKind = 'hospital' | 'police' | 'station';

export interface Civic {
  id: string;
  kind: CivicKind;
  name: Phrase;
  /** Where one stands at its door, on the pavement. */
  x: number;
  z: number;
  /** Which way its door faces (out). */
  face: number;
}

type Name = [string, string?];
const NAMES: Record<string, { hospital: Name; police: Name; station: (side: 'N' | 'E' | 'S' | 'W') => Name }> = {
  ja: {
    hospital: ['中央病院', 'ちゅうおうびょういん'],
    police: ['警察署', 'けいさつしょ'],
    station: (s) => ({ N: ['北駅', 'きたえき'], E: ['東駅', 'ひがしえき'], S: ['南駅', 'みなみえき'], W: ['西駅', 'にしえき'] })[s] as Name,
  },
  zh: {
    hospital: ['中心医院', 'zhōngxīn yīyuàn'],
    police: ['警察局', 'jǐngchájú'],
    station: (s) => ({ N: ['北站', 'běi zhàn'], E: ['东站', 'dōng zhàn'], S: ['南站', 'nán zhàn'], W: ['西站', 'xī zhàn'] })[s] as Name,
  },
  ko: { hospital: ['중앙병원'], police: ['경찰서'], station: (s) => [({ N: '북역', E: '동역', S: '남역', W: '서역' })[s]] },
  es: { hospital: ['Hospital Central'], police: ['Comisaría'], station: (s) => [`Estación ${({ N: 'Norte', E: 'Este', S: 'Sur', W: 'Oeste' })[s]}`] },
  fr: { hospital: ['Hôpital central'], police: ['Commissariat'], station: (s) => [({ N: 'Gare du Nord', E: 'Gare de l’Est', S: 'Gare du Sud', W: 'Gare de l’Ouest' })[s]] },
  de: { hospital: ['Zentralkrankenhaus'], police: ['Polizeiwache'], station: (s) => [({ N: 'Nordbahnhof', E: 'Ostbahnhof', S: 'Südbahnhof', W: 'Westbahnhof' })[s]] },
};
const EN = { hospital: 'Central Hospital', police: 'Police Station', station: (s: 'N' | 'E' | 'S' | 'W') => `${({ N: 'North', E: 'East', S: 'South', W: 'West' })[s]} Station` };

function named(language: string, pick: (n: (typeof NAMES)[string]) => Name, english: string): Phrase {
  const n = NAMES[language];
  if (!n) return { say: english, meaning: english };
  const [say, reading] = pick(n);
  return { say, reading, meaning: english };
}

/** The hospital, the police station and the stations of a city. Pure. */
export function civicPlaces(places: Place[], streets: Streets, language: string): Civic[] {
  const doors = places.filter((p) => p.kind === 'door' && !p.tall);
  const nearestDoor = (x: number, z: number, not: Place[] = []) =>
    doors.filter((d) => !not.includes(d)).reduce<Place | null>((best, d) => (!best || Math.hypot(d.x - x, d.z - z) < Math.hypot(best.x - x, best.z - z) ? d : best), null);
  const out: Civic[] = [];
  // The police near the middle, east of the square; the hospital out towards the north-west.
  const police = nearestDoor(PITCH, 10);
  const hospital = nearestDoor(-PITCH * 2, -PITCH * 2, police ? [police] : []);
  if (hospital) out.push({ id: 'hospital', kind: 'hospital', name: named(language, (n) => n.hospital, EN.hospital), x: hospital.x, z: hospital.z, face: hospital.face + Math.PI });
  if (police) out.push({ id: 'police', kind: 'police', name: named(language, (n) => n.police, EN.police), x: police.x, z: police.z, face: police.face + Math.PI });
  // A station under the middle of each side of the railway's loop.
  const sides: ['N' | 'E' | 'S' | 'W', number, number][] = [['N', 0, -RAIL.half], ['E', RAIL.half, 0], ['S', 0, RAIL.half], ['W', -RAIL.half, 0]];
  for (const [side, x, z] of sides) {
    const at = streets.point(streets.nearest(x + 12, z + 12));
    out.push({ id: `station-${side}`, kind: 'station', name: named(language, (n) => n.station(side), EN.station(side)), x: at.x, z: at.z, face: Math.atan2(x - at.x, z - at.z) });
  }
  return out;
}
