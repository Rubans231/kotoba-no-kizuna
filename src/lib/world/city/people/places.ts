import { random } from '../../random';
import { signPhrase } from '../encounters';
import { PITCH } from '../plan';
import type { CityPlan } from '../plan';
import { RING, ringAt } from './paths';
import type { RingPoint, Streets } from './paths';

/**
 * Where people go: the doors of the buildings (homes and work), the shops
 * behind the signs, the vending machines, benches, bus stops and kiosks, the
 * parks, the squares of the districts, and spaces at the kerb where cars are
 * parked. Each is reached from a point of a block's ring of pavement. Pure.
 */

export type PlaceKind = 'door' | 'shop' | 'food' | 'cafe' | 'vending' | 'bench' | 'stop' | 'park' | 'square' | 'kiosk' | 'parking';

export interface Place {
  id: number;
  kind: PlaceKind;
  /** Where one stands there. */
  x: number;
  z: number;
  /** Which way one faces there. */
  face: number;
  /** Where it is reached from the pavement. */
  at: RingPoint;
  /** A shop's sign, in the language. */
  word?: string;
  /** A square: its district, by its place in plan.districts. */
  district?: number;
  /** Parking: where the car stands, and which way it faces (it drives off that way). */
  car?: { x: number; z: number; turn: number };
  /** A door of a tall building: work, more than home. */
  tall?: boolean;
}

/** Classifies a shop by what its sign means. Pure. */
export function shopKind(word: string, language: string): 'shop' | 'food' | 'cafe' {
  const meaning = `${signPhrase(word, language).meaning} ${word}`.toLowerCase();
  if (/caf|coffee|tea/.test(meaning)) return 'cafe';
  if (/ramen|sushi|noodle|bakery|izakaya|market|snack|bazaar|pub|food|bread|pan/.test(meaning)) return 'food';
  return 'shop';
}

/** What a place is, in a few English words, for talk and the language model. */
export function placeName(place: Place, districts: CityPlan['districts']): string {
  switch (place.kind) {
    case 'door':
      return 'a building';
    case 'shop':
    case 'food':
    case 'cafe':
      return place.word ? `the shop with the sign "${place.word}"` : 'a shop';
    case 'vending':
      return 'a vending machine';
    case 'bench':
      return 'a bench';
    case 'stop':
      return 'the bus stop';
    case 'park':
      return 'the park';
    case 'square':
      return place.district !== undefined ? `the ${districts[place.district]?.name ?? 'square'} square` : 'the square';
    case 'kiosk':
      return 'a kiosk';
    case 'parking':
      return 'a parked car';
  }
}

export function findPlaces(plan: CityPlan, streets: Streets, words: string[], language: string): Place[] {
  const places: Place[] = [];
  const add = (kind: PlaceKind, x: number, z: number, face: number, extra: Partial<Place> = {}) => {
    const at = streets.nearest(x, z);
    places.push({ id: places.length, kind, x, z, face, at, ...extra });
  };
  // Facing it: the furniture's front is along its turn.
  for (const prop of plan.props) {
    const front = { x: Math.sin(prop.turn), z: Math.cos(prop.turn) };
    if (prop.piece === 'vending') add('vending', prop.x + front.x * 0.9, prop.z + front.z * 0.9, prop.turn + Math.PI);
    // A bench is sat on facing the way it faces (its back is behind).
    else if (prop.piece === 'bench') add('bench', prop.x + front.x * 0.05, prop.z + front.z * 0.05, prop.turn);
    else if (prop.piece === 'shelter') add('stop', prop.x + front.x * 0.5, prop.z + front.z * 0.5, prop.turn + Math.PI);
    else if (prop.piece === 'kiosk') add('kiosk', prop.x + front.x * 1.9, prop.z + front.z * 1.9, prop.turn + Math.PI);
  }
  // Shops: in front of the signs a person can read.
  if (words.length) {
    for (const sign of plan.signs) {
      if (sign.topic || sign.y >= 9) continue;
      const word = words[sign.word % words.length];
      add(shopKind(word, language), sign.x + Math.sin(sign.turn) * 0.8, sign.z + Math.cos(sign.turn) * 0.8, sign.turn + Math.PI, { word });
    }
  }
  for (const block of plan.blocks) {
    if (!block.park) continue;
    // Round the fountain.
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      add('park', block.x + Math.sin(a) * 7.5, block.z + Math.cos(a) * 7.5, a + Math.PI);
    }
  }
  plan.districts.forEach((d, i) => {
    if (i === 0) return;
    add('square', d.arrive.x + 3, d.arrive.z, Math.PI, { district: i });
    add('square', d.arrive.x - 5, d.arrive.z - 2, Math.PI, { district: i });
  });
  // Doors: on a building's wall that faces the street.
  for (const b of plan.buildings) {
    const cx = Math.round(b.x / PITCH) * PITCH;
    const cz = Math.round(b.z / PITCH) * PITCH;
    const sx = Math.abs(b.x - cx) > 4 ? Math.sign(b.x - cx) : 0;
    const sz = Math.abs(b.z - cz) > 4 ? Math.sign(b.z - cz) : 0;
    const tall = b.h > 40;
    // A tower in the middle of its block: its south side.
    const [nx, nz] = sz ? [0, sz] : sx ? [sx, 0] : [0, 1];
    const face = nx ? b.w / 2 : b.d / 2;
    // Beside the middle, so as not to stand in a sign's shop.
    const along = (nx ? b.d : b.w) * 0.25;
    add('door', b.x + nx * (face + 0.5) + (nx ? 0 : along), b.z + nz * (face + 0.5) + (nx ? along : 0), Math.atan2(-nx, -nz), { tall });
  }
  // Spaces at the kerb: a car parked in some, for those who leave with luggage.
  const next = random(plan.seed ^ 0x7a3c11);
  const quiet = plan.blocks.filter((b) => !plan.districts.some((d) => d.x === b.x && d.z === b.z));
  for (let k = 0; k < Math.min(10, quiet.length); k++) {
    const block = quiet[Math.floor(next() * quiet.length)];
    const side = Math.floor(next() * 4);
    const [nx, nz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
    // Right-hand traffic: on this kerb, cars go this way.
    const dir = nx ? nx : -nz;
    const turn = nx ? (dir > 0 ? 0 : Math.PI) : (dir * Math.PI) / 2;
    const along = 12 * (next() < 0.5 ? 1 : -1);
    const carX = block.x + nx * 31.85 + (nx ? 0 : along);
    const carZ = block.z + nz * 31.85 + (nx ? along : 0);
    if (places.some((p) => p.car && Math.hypot(p.car.x - carX, p.car.z - carZ) < 10)) continue;
    // Behind the car, on the pavement: where the boot is.
    const back = { x: -Math.sin(turn) * 2.7, z: -Math.cos(turn) * 2.7 };
    const x = block.x + nx * 30.3 + (nx ? 0 : along) + (nx ? 0 : back.x);
    const z = block.z + nz * 30.3 + (nx ? along : 0) + (nx ? back.z : 0);
    add('parking', x, z, Math.atan2(nx, nz), { car: { x: carX, z: carZ, turn } });
  }
  return places;
}

/** The point of the ring where a place is reached: for the tests. */
export function accessPoint(streets: Streets, place: Place): { x: number; z: number } {
  const b = streets.blocks[place.at.block];
  return ringAt(b.x, b.z, place.at.s);
}

export { RING };
