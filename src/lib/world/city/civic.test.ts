import { describe, expect, it } from 'vitest';
import { civicPlaces } from './civic';
import { generateCity } from './plan';
import { Streets } from './people/paths';
import { findPlaces } from './people/places';
import { signWords } from './styles';

describe('the city’s public buildings', () => {
  it('has a hospital, a police station and four stations, named in the language, the same for the same city', () => {
    const plan = generateCity({ seed: 3, style: 'neon', names: ['A', 'B', 'C', 'D'], title: 'Japanese' });
    const streets = new Streets(plan);
    const places = findPlaces(plan, streets, signWords('neon', 'ja'), 'ja');
    const civic = civicPlaces(places, streets, 'ja');
    expect(civic.map((c) => c.kind).sort()).toEqual(['hospital', 'police', 'station', 'station', 'station', 'station']);
    expect(civic.find((c) => c.kind === 'hospital')?.name).toEqual({ say: '中央病院', reading: 'ちゅうおうびょういん', meaning: 'Central Hospital' });
    expect(civicPlaces(places, streets, 'ja')).toEqual(civic);
    expect(civicPlaces(places, streets, 'xx').find((c) => c.kind === 'police')?.name.say).toBe('Police Station');
  });
});
