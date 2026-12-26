import type { Phrase } from './encounters';
import type { CivicKind } from './civic';
import { line } from './people/lines';
import type { Group } from './people/lines';
import type { Place, PlaceKind } from './people/places';
import type { Goal, Person } from './people/town';
import { thingName } from './people/things';
import type { ThingKind } from './people/things';

/**
 * The insides of the city's buildings: which places can be gone into (a
 * café, a restaurant, a shop by its sign, the police station, the hospital,
 * a station; a home when someone who likes you asks you in), what each kind
 * of room holds (one layout per kind, reused: only who is there and the
 * name over the counter change), where the people inside sit, queue or
 * browse, who serves behind the counter, and what is sold there. Who is
 * inside is the town's: those whose errand at that place has them 'inside'.
 * Pure, for the scene (src/features/world/city/interiorScene.ts) and the tests.
 *
 * A room's own coordinates: its floor's middle at 0, the door in the front
 * wall (+z), the counter at the back (-z). A piece faces +z at turn 0, as
 * in the street (its front is where one sits or is served from).
 */

export type InteriorKind = 'cafe' | 'restaurant' | 'shop' | 'police' | 'hospital' | 'station' | 'home';

export interface Furniture {
  piece: string;
  x: number;
  z: number;
  turn: number;
  /** Standing on something (a till on the counter). */
  y?: number;
  scale?: number;
  /** Its own colour, for the pieces that have one (sofas, blankets, goods). */
  colour?: string;
}

/** Where someone is in a room: sitting (a chair, a bench, the sofa), standing (queueing), or browsing the shelves. */
export interface Spot {
  x: number;
  z: number;
  turn: number;
  pose: 'sit' | 'stand' | 'browse';
  /** Sitting at a table: where their cup or plate goes. */
  table?: { x: number; z: number; y: number };
  /** The player can sit here too. */
  seat?: boolean;
}

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface Layout {
  kind: InteriorKind;
  /** Inside, m: across (x), deep (z), high. */
  width: number;
  depth: number;
  height: number;
  colours: { floor: string; wall: string; ceiling: string; trim: string };
  furniture: Furniture[];
  /** What can't be walked through. */
  solids: Rect[];
  /** Where the people inside go, the likeliest first. */
  spots: Spot[];
  /** Who works there: where they stand, and what they wear. */
  staff: { x: number; z: number; turn: number; wear: 'apron' | 'police' | 'nurse' | 'station' | 'shop' }[];
  /** Where one is served (E at the counter): what it does there. */
  counter: { x: number; z: number; does: 'buy' | 'ask' | 'ticket' } | null;
  /** The board over the counter with the place's name: on the back wall at this x. */
  board: { x: number; y: number; z: number };
  /** The door, in the front wall: where one stands just in. */
  door: { x: number; z: number };
  /** Those who aren't the town's (travellers in the hall, patients waiting): so many at most, sitting in the spots from the last. */
  passers: number;
}

/** A hanging lamp's cord goes up through the ceiling this far, so that it hangs out of the camera's way. */
const LAMP_UP = 0.5;

/** Which room a place has, if it can be gone into. Homes only when asked in. */
export function interiorOf(kind: PlaceKind | CivicKind): InteriorKind | null {
  switch (kind) {
    case 'cafe':
      return 'cafe';
    case 'food':
      return 'restaurant';
    case 'shop':
      return 'shop';
    case 'police':
    case 'hospital':
    case 'station':
      return kind;
    case 'door':
      return 'home';
    default:
      return null;
  }
}

// --- The rooms. ----------------------------------------------------------------

/** A round table with chairs about it, facing it: the chairs are seats, with the table before them. */
function tableWithChairs(out: { furniture: Furniture[]; solids: Rect[]; spots: Spot[] }, x: number, z: number, chairs: number, start = 0, scale = 1) {
  out.furniture.push({ piece: 'int_table', x, z, turn: 0, scale });
  out.solids.push({ x, z, w: 0.9 * scale, d: 0.9 * scale });
  for (let k = 0; k < chairs; k++) {
    const a = start + (k / chairs) * Math.PI * 2;
    const cx = x + Math.sin(a) * 0.9 * scale;
    const cz = z + Math.cos(a) * 0.9 * scale;
    // Facing the table.
    const turn = a + Math.PI;
    out.furniture.push({ piece: 'int_chair', x: cx, z: cz, turn });
    out.spots.push({ x: cx, z: cz, turn, pose: 'sit', seat: true, table: { x: x + Math.sin(a) * 0.32 * scale, z: z + Math.cos(a) * 0.32 * scale, y: 0.76 } });
  }
}

/** A street bench indoors (a waiting room's): two sitting on it. */
function bench(out: { furniture: Furniture[]; solids: Rect[]; spots: Spot[] }, x: number, z: number, turn: number) {
  out.furniture.push({ piece: 'bench', x, z, turn });
  const along = Math.abs(Math.sin(turn)) > 0.5;
  out.solids.push(along ? { x, z, w: 0.5, d: 1.9 } : { x, z, w: 1.9, d: 0.5 });
  for (const side of [-0.45, 0.45]) {
    const sx = x + Math.cos(turn) * side + Math.sin(turn) * 0.05;
    const sz = z - Math.sin(turn) * side + Math.cos(turn) * 0.05;
    out.spots.push({ x: sx, z: sz, turn, pose: 'sit', seat: true });
  }
}

function room(kind: InteriorKind, width: number, depth: number, colours: Layout['colours']): Layout {
  return {
    kind, width, depth, height: 3.6, colours, furniture: [], solids: [], spots: [], staff: [], counter: null,
    board: { x: 0, y: 2.55, z: -depth / 2 + 0.05 }, door: { x: 0, z: depth / 2 - 1.1 }, passers: 0,
  };
}

function cafe(): Layout {
  const r = room('cafe', 12, 10, { floor: '#8a5a3c', wall: '#efe3cf', ceiling: '#f4ece0', trim: '#5a3a28' });
  // The counter along the back, the barista behind it, the machine behind her.
  r.furniture.push({ piece: 'int_counter', x: 2.5, z: -3.6, turn: 0 }, { piece: 'int_till', x: 1.5, z: -3.6, turn: Math.PI, y: 1.05 }, { piece: 'int_espresso', x: 3.4, z: -4.6, turn: 0, y: 0 });
  r.furniture.push({ piece: 'int_counter', x: 3.4, z: -4.75, turn: Math.PI, scale: 0.6 });
  r.solids.push({ x: 2.5, z: -3.6, w: 3.1, d: 0.8 }, { x: 3.4, z: -4.75, w: 1.9, d: 0.5 });
  r.staff.push({ x: 2.4, z: -4.2, turn: 0, wear: 'apron' });
  r.counter = { x: 2.5, z: -2.75, does: 'buy' };
  r.board = { x: 2.5, y: 2.5, z: -5 + 0.05 };
  tableWithChairs(r, -3.4, -2.4, 2, Math.PI / 2);
  tableWithChairs(r, -3.4, 0.9, 2, Math.PI / 2);
  tableWithChairs(r, 0.2, -0.4, 3, 0.4);
  tableWithChairs(r, 3.6, 1.2, 2, Math.PI / 2);
  // Queueing at the counter.
  r.spots.push({ x: 2.5, z: -2.55, turn: Math.PI, pose: 'stand' }, { x: 2.3, z: -1.65, turn: Math.PI, pose: 'stand' });
  r.furniture.push({ piece: 'int_plant', x: -5.4, z: -4.4, turn: 0 }, { piece: 'int_plant', x: 5.4, z: 4.2, turn: 0 }, { piece: 'int_plant', x: -5.4, z: 4.2, turn: 0 });
  for (const [x, z] of [[-3.4, -2.4], [-3.4, 0.9], [0.2, -0.4], [3.6, 1.2]]) r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  r.door = { x: -1.5, z: 3.9 };
  return r;
}

function restaurant(): Layout {
  const r = room('restaurant', 14, 11, { floor: '#6b4a36', wall: '#e8d9c0', ceiling: '#3a2a22', trim: '#a8402f' });
  r.furniture.push({ piece: 'int_counter', x: -3, z: -4.1, turn: 0 }, { piece: 'int_counter', x: 0.1, z: -4.1, turn: 0 }, { piece: 'int_till', x: -4, z: -4.1, turn: Math.PI, y: 1.05 });
  r.solids.push({ x: -1.45, z: -4.1, w: 6.2, d: 0.8 });
  r.staff.push({ x: -3.2, z: -4.8, turn: 0, wear: 'apron' }, { x: 0.4, z: -4.8, turn: 0, wear: 'apron' });
  r.counter = { x: -3, z: -3.25, does: 'buy' };
  r.board = { x: -1.5, y: 2.55, z: -5.5 + 0.05 };
  for (const [x, z] of [[-4, -0.6], [-0.6, -0.6], [2.8, -0.6], [-4, 2.6], [2.8, 2.6]]) {
    tableWithChairs(r, x, z, 4, Math.PI / 4, 1.25);
    r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  }
  r.spots.push({ x: -3, z: -3.05, turn: Math.PI, pose: 'stand' });
  r.furniture.push({ piece: 'int_plant', x: 6.3, z: -4.9, turn: 0 }, { piece: 'int_plant', x: -6.3, z: 4.7, turn: 0 });
  r.door = { x: 0.6, z: 4.4 };
  return r;
}

function shop(): Layout {
  const r = room('shop', 12, 10, { floor: '#d8dcdf', wall: '#f3f4f1', ceiling: '#fafafa', trim: '#3f8f86' });
  // Shelves along the back and in two rows; the fridge; the till by the door.
  for (const x of [-3.8, -1.6]) {
    r.furniture.push({ piece: 'int_shelf', x, z: -4.7, turn: 0, colour: x < -2 ? '#d9323a' : '#2f5fa8' });
    r.spots.push({ x, z: -3.9, turn: Math.PI, pose: 'browse' });
  }
  r.solids.push({ x: -2.7, z: -4.7, w: 4.1, d: 0.5 });
  for (const [z, colour] of [[-1.6, '#e3b04b'], [1.2, '#3f8f52']] as const) {
    for (const x of [-3.6, -1.4]) {
      r.furniture.push({ piece: 'int_shelf', x, z: z - 0.24, turn: Math.PI, colour }, { piece: 'int_shelf', x, z: z + 0.24, turn: 0, colour });
      r.spots.push({ x, z: z + 1.05, turn: Math.PI, pose: 'browse' }, { x, z: z - 1.05, turn: 0, pose: 'browse' });
    }
    r.solids.push({ x: -2.5, z, w: 4.2, d: 1.0 });
  }
  r.furniture.push({ piece: 'int_fridge', x: -5.55, z: -1.5, turn: Math.PI / 2 }, { piece: 'int_fridge', x: -5.55, z: 0.0, turn: Math.PI / 2 });
  r.solids.push({ x: -5.55, z: -0.75, w: 0.8, d: 2.6 });
  r.spots.push({ x: -4.65, z: -0.9, turn: -Math.PI / 2, pose: 'browse' });
  r.furniture.push({ piece: 'int_counter', x: 3.2, z: 1.6, turn: -Math.PI / 2 }, { piece: 'int_till', x: 3.2, z: 2.3, turn: Math.PI / 2, y: 1.05 });
  r.solids.push({ x: 3.2, z: 1.6, w: 0.8, d: 3.1 });
  r.staff.push({ x: 3.9, z: 1.6, turn: -Math.PI / 2, wear: 'shop' });
  r.counter = { x: 2.35, z: 1.6, does: 'buy' };
  r.spots.push({ x: 2.2, z: 1.6, turn: Math.PI / 2, pose: 'stand' }, { x: 2.2, z: 0.6, turn: Math.PI / 2, pose: 'stand' });
  r.furniture.push({ piece: 'int_shelf', x: 3.5, z: -4.7, turn: 0, colour: '#7a4fa0' }, { piece: 'int_plant', x: 5.4, z: -4.5, turn: 0 });
  r.solids.push({ x: 3.5, z: -4.7, w: 2.1, d: 0.5 });
  r.spots.push({ x: 3.5, z: -3.9, turn: Math.PI, pose: 'browse' });
  for (const [x, z] of [[-2.6, -3], [-2.6, 0], [-2.6, 3], [2.5, -2]]) r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  r.board = { x: 1.2, y: 2.55, z: -5 + 0.05 };
  r.door = { x: 1.2, z: 3.9 };
  return r;
}

function police(): Layout {
  const r = room('police', 12, 10, { floor: '#7d8690', wall: '#dfe4ea', ceiling: '#eef1f4', trim: '#1f2d4d' });
  r.furniture.push({ piece: 'int_desk', x: 0, z: -2.8, turn: 0 });
  r.solids.push({ x: 0, z: -2.8, w: 3.4, d: 0.95 });
  r.staff.push({ x: -0.6, z: -3.6, turn: 0, wear: 'police' }, { x: 3.5, z: -4.2, turn: -2.4, wear: 'police' });
  r.counter = { x: -0.6, z: -1.85, does: 'ask' };
  bench(r, -5.3, -0.5, Math.PI / 2);
  bench(r, -5.3, 2.2, Math.PI / 2);
  bench(r, 5.3, 1.2, -Math.PI / 2);
  r.spots.push({ x: 0.8, z: -1.75, turn: Math.PI, pose: 'stand' });
  r.furniture.push({ piece: 'int_plant', x: 5.4, z: -4.5, turn: 0 }, { piece: 'int_plant', x: -5.4, z: 4.3, turn: 0 });
  r.furniture.push({ piece: 'int_shelf', x: -3.8, z: -4.7, turn: 0, colour: '#c9ced6' });
  r.solids.push({ x: -3.8, z: -4.7, w: 2.1, d: 0.5 });
  for (const [x, z] of [[-2.5, -1], [2.5, -1], [0, 2]]) r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  r.board = { x: 0, y: 2.6, z: -5 + 0.05 };
  r.door = { x: 0, z: 3.9 };
  return r;
}

function hospital(): Layout {
  const r = room('hospital', 14, 11, { floor: '#cfe0e4', wall: '#f5f8f8', ceiling: '#ffffff', trim: '#3f9fae' });
  r.furniture.push({ piece: 'int_desk', x: 3.6, z: -3.2, turn: 0 });
  r.solids.push({ x: 3.6, z: -3.2, w: 3.4, d: 0.95 });
  r.staff.push({ x: 3.2, z: -4.0, turn: 0, wear: 'nurse' }, { x: -4.6, z: -2.6, turn: Math.PI / 2, wear: 'nurse' });
  r.counter = { x: 3.4, z: -2.25, does: 'ask' };
  // Beds along the left, a waiting room of benches on the right.
  for (const z of [-3.6, -1.0]) {
    r.furniture.push({ piece: 'int_bed', x: -5.8, z, turn: Math.PI / 2, colour: '#9ec9e8' });
    r.solids.push({ x: -5.8, z, w: 2.1, d: 1.1 });
  }
  bench(r, 1.0, 1.0, Math.PI);
  bench(r, 3.8, 1.0, Math.PI);
  bench(r, 1.0, 3.4, Math.PI);
  r.spots.push({ x: 3.4, z: -2.05, turn: Math.PI, pose: 'stand' });
  r.furniture.push({ piece: 'int_plant', x: 6.4, z: 4.8, turn: 0 }, { piece: 'int_plant', x: -1.8, z: -4.9, turn: 0 });
  for (const [x, z] of [[-4.8, -2.3], [3, -1], [2.4, 2.5]]) r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  r.board = { x: 3.6, y: 2.6, z: -5.5 + 0.05 };
  r.door = { x: 4.8, z: 4.4 };
  r.passers = 4;
  return r;
}

function station(): Layout {
  const r = room('station', 16, 12, { floor: '#9a968c', wall: '#e6e1d6', ceiling: '#c9c4b8', trim: '#2f5fa8' });
  r.height = 4.6;
  // The ticket office at the back, the machines by it, the gates to the trains across the middle.
  r.furniture.push({ piece: 'int_counter', x: -4.5, z: -5.1, turn: 0 }, { piece: 'int_till', x: -4.5, z: -5.1, turn: Math.PI, y: 1.05 });
  r.solids.push({ x: -4.5, z: -5.1, w: 3.1, d: 0.8 });
  r.staff.push({ x: -4.5, z: -5.7, turn: 0, wear: 'station' });
  r.counter = { x: -4.5, z: -4.25, does: 'ticket' };
  for (const x of [-1.5, -0.3]) {
    r.furniture.push({ piece: 'vending', x, z: -5.5, turn: 0 });
    r.solids.push({ x, z: -5.5, w: 1.1, d: 0.8 });
  }
  for (const x of [2, 3.6, 5.2, 6.8]) {
    r.furniture.push({ piece: 'int_gate', x, z: -3.2, turn: 0 });
    r.solids.push({ x, z: -3.2, w: 0.35, d: 1.45 });
  }
  r.solids.push({ x: 7.6, z: -3.2, w: 0.8, d: 1.45 });
  bench(r, -6.9, 0, Math.PI / 2);
  bench(r, -6.9, 2.6, Math.PI / 2);
  bench(r, 0, 2.2, Math.PI);
  bench(r, 3.5, 2.2, Math.PI);
  r.spots.push({ x: -4.5, z: -4.05, turn: Math.PI, pose: 'stand' }, { x: -4.3, z: -3.1, turn: Math.PI, pose: 'stand' }, { x: 4.4, z: -1.6, turn: Math.PI, pose: 'stand' });
  for (const [x, z] of [[-4, -2], [4, -2], [-4, 3], [4, 3]]) r.furniture.push({ piece: 'int_lamp', x, z, turn: 0, y: r.height + LAMP_UP });
  r.board = { x: 4.4, y: 3.3, z: -6 + 0.05 };
  r.door = { x: 0, z: 4.9 };
  r.passers = 6;
  return r;
}

function home(): Layout {
  const r = room('home', 10, 8, { floor: '#b08a62', wall: '#f1e7d8', ceiling: '#fbf7f0', trim: '#7c5a48' });
  r.height = 3;
  r.furniture.push({ piece: 'int_sofa', x: -2.2, z: 0.6, turn: Math.PI, colour: '#5f8f7a' });
  r.solids.push({ x: -2.2, z: 0.6, w: 2.0, d: 0.9 });
  for (const side of [-0.5, 0.5]) r.spots.push({ x: -2.2 + side, z: 0.45, turn: Math.PI, pose: 'sit', seat: true });
  r.furniture.push({ piece: 'int_table', x: -2.2, z: -0.9, turn: 0, scale: 0.75 });
  r.solids.push({ x: -2.2, z: -0.9, w: 0.7, d: 0.7 });
  // The kitchen at the back, the table to eat at.
  r.furniture.push({ piece: 'int_counter', x: 2.6, z: -3.55, turn: 0 }, { piece: 'int_fridge', x: 4.55, z: -3.5, turn: 0 });
  r.solids.push({ x: 2.6, z: -3.55, w: 3.1, d: 0.8 }, { x: 4.55, z: -3.5, w: 1.2, d: 0.8 });
  r.spots.push({ x: 2.2, z: -2.75, turn: 0, pose: 'stand' });
  tableWithChairs(r, 2.4, 0.2, 2, Math.PI / 2);
  r.furniture.push({ piece: 'int_bed', x: -4.0, z: -2.8, turn: Math.PI / 2, colour: '#b8555f' });
  r.solids.push({ x: -4.0, z: -2.8, w: 2.1, d: 1.1 });
  r.furniture.push({ piece: 'int_plant', x: 4.5, z: 3.3, turn: 0 }, { piece: 'int_lamp', x: -2.2, z: -0.2, turn: 0, y: r.height + LAMP_UP }, { piece: 'int_lamp', x: 2.4, z: -1.5, turn: 0, y: r.height + LAMP_UP });
  r.spots.push({ x: 0.4, z: 2.2, turn: Math.PI, pose: 'stand' });
  r.door = { x: 1.2, z: 2.9 };
  r.board = { x: 0, y: -10, z: 0 };
  return r;
}

const MADE: Partial<Record<InteriorKind, Layout>> = {};
const MAKERS: Record<InteriorKind, () => Layout> = { cafe, restaurant, shop, police, hospital, station, home };

/** The room of a kind: one, made once. Pure. */
export function layoutOf(kind: InteriorKind): Layout {
  return (MADE[kind] ??= MAKERS[kind]());
}

// --- Who is inside. -------------------------------------------------------------

const top = (p: Pick<Person, 'goals'>): Goal | undefined => p.goals[p.goals.length - 1];

/**
 * The town's people inside a place now: there on an errand that has them go
 * in (a drink, a meal, shopping, work), or at home. Still theirs when they
 * stop to talk with the player. Pure.
 */
export function whoIsInside(people: readonly Pick<Person, 'goals' | 'home'>[], place: Place): number[] {
  const out: number[] = [];
  people.forEach((p, id) => {
    const g = top(p);
    if (g?.do === 'errand' && g.arrived && g.errand.pose === 'inside' && g.errand.place.id === place.id) out.push(id);
    else if (g?.do === 'inside' && p.home.id === place.id) out.push(id);
  });
  return out;
}

/** A number from a person's id, the same each time: which spot they like. */
const hash = (id: number) => {
  let h = (id + 1) * 0x9e3779b1;
  h ^= h >>> 15;
  return Math.abs(h);
};

/**
 * Where each of them is in the room: whoever was already somewhere stays;
 * whoever comes in takes a free spot (the first ones preferred, then by
 * their own liking); no room left, they are out of sight (in the back).
 * `taken`: spots someone else (the player) is in. Pure.
 */
export function assignSpots(layout: Layout, ids: readonly number[], previous: ReadonlyMap<number, number>, taken: ReadonlySet<number> = new Set()): Map<number, number> {
  const out = new Map<number, number>();
  const used = new Set(taken);
  for (const id of ids) {
    const was = previous.get(id);
    if (was !== undefined && !used.has(was)) {
      out.set(id, was);
      used.add(was);
    }
  }
  const free = () => layout.spots.map((_, k) => k).filter((k) => !used.has(k));
  for (const id of ids) {
    if (out.has(id)) continue;
    const open = free();
    if (!open.length) break;
    // The better half of what's free, by their own liking.
    const choice = open.slice(0, Math.max(1, Math.ceil(open.length / 2)));
    const k = choice[hash(id) % choice.length];
    out.set(id, k);
    used.add(k);
  }
  return out;
}

/** The free seat nearest to (x, z) within `within` m, for the player: its number. Pure. */
export function freeSeat(layout: Layout, x: number, z: number, within: number, taken: ReadonlySet<number>): number | null {
  let best: number | null = null;
  let bestD = within;
  layout.spots.forEach((s, k) => {
    if (!s.seat || taken.has(k)) return;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) [best, bestD] = [k, d];
  });
  return best;
}

// --- What is sold, and what is said. -----------------------------------------------

export interface MenuItem {
  kind: ThingKind;
  variant: number;
  name: Phrase;
}

/** What the counter sells, named in the language. Nothing where nothing is sold. Pure. */
export function counterMenu(kind: InteriorKind, language: string): MenuItem[] {
  switch (kind) {
    case 'cafe':
      return [
        { kind: 'can', variant: 0, name: line(language, 'menu_cafe', 0) },
        { kind: 'can', variant: 1, name: line(language, 'menu_cafe', 1) },
        { kind: 'food', variant: 2, name: line(language, 'menu_cafe', 2) },
      ];
    case 'restaurant':
      return [0, 1, 2].map((k) => ({ kind: 'food' as const, variant: k, name: line(language, 'menu_food', k) }));
    case 'shop':
      return [
        ...[0, 1, 2, 3].map((k) => ({ kind: 'food' as const, variant: k, name: line(language, 'items', k) })),
        { kind: 'flowers', variant: 0, name: thingName('flowers', language) },
        { kind: 'newspaper', variant: 0, name: thingName('newspaper', language) },
      ];
    default:
      return [];
  }
}

const GREETING: Record<InteriorKind, Group | null> = {
  cafe: 'welcome', restaurant: 'welcome', shop: 'welcome', police: 'deskPolice', hospital: 'deskHospital', station: 'deskStation', home: 'comeIn',
};

/** What whoever serves says when you come to the counter (or, at home, to the door). Pure. */
export function greeting(kind: InteriorKind, language: string): Phrase | null {
  const group = GREETING[kind];
  return group ? line(language, group, 0) : null;
}

/** How fond of the player a resident must be to ask them in. */
export const INVITE_FONDNESS = 1.5;

/** Whether someone at home asks the player in, by how much they like them. Pure. */
export function asksIn(opinion: number): boolean {
  return opinion >= INVITE_FONDNESS;
}

// --- Going in. --------------------------------------------------------------------

export interface Entrance {
  kind: InteriorKind;
  /** The place (a shop, café...); a civic place by its id. */
  place: Place | null;
  civic: string | null;
  /** Its name: the sign's word, or the civic place's. */
  name: Phrase | null;
  /** Where one stands outside its door, and the way out from it. */
  x: number;
  z: number;
  out: number;
}

/**
 * The doors the player can go in at, from the city's places (shops, cafés,
 * restaurants, by their signs) and its public buildings. Homes are not among
 * them: those need asking in. Pure.
 */
export function entrances(places: readonly Place[], civic: readonly { id: string; kind: CivicKind; name: Phrase; x: number; z: number; face: number }[], signName: (word: string) => Phrase): Entrance[] {
  const out: Entrance[] = [];
  for (const p of places) {
    const kind = p.kind === 'door' ? null : interiorOf(p.kind);
    if (!kind) continue;
    out.push({ kind, place: p, civic: null, name: p.word ? signName(p.word) : null, x: p.x, z: p.z, out: p.face + Math.PI });
  }
  for (const c of civic) {
    const kind = interiorOf(c.kind);
    if (!kind) continue;
    const door = c.kind === 'station' ? null : places.find((p) => p.kind === 'door' && Math.hypot(p.x - c.x, p.z - c.z) < 0.01) ?? null;
    out.push({ kind, place: door, civic: c.id, name: c.name, x: c.x, z: c.z, out: c.face });
  }
  return out;
}

/** The entrance the player is at: near it (and not facing away, for a shop's). Pure. */
export function entranceAt(list: readonly Entrance[], x: number, z: number, facing: number): Entrance | null {
  let best: Entrance | null = null;
  let bestD = Infinity;
  for (const e of list) {
    const d = Math.hypot(e.x - x, e.z - z);
    const within = e.civic ? (e.kind === 'station' ? 5 : 2.8) : 2.2;
    if (d > within || d >= bestD) continue;
    // Facing its door, more or less (the door is the way in: against `out`).
    if (d > 0.8 && e.kind !== 'station' && Math.cos(facing - (e.out + Math.PI)) < -0.2) continue;
    best = e;
    bestD = d;
  }
  return best;
}
