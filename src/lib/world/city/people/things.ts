import type { Phrase } from '../encounters';
import { KERB } from '../plan';
import type { CityPlan } from '../plan';
import type { CitySolids } from '../walk';
import { groundAt } from '../walk';
import type { Place } from './places';

/**
 * Everything in the city that can be dealt with: what people carry (a
 * suitcase, a bag with the shopping in it, a parcel, a drink, a ball,
 * flowers...) and what stands in the street (benches, vending machines,
 * bins, lamps, trees, bus stops, kiosks, fountains, doors, parked cars,
 * signs). A thing has a weight, maybe an owner, maybe someone holding it,
 * and what can be done with it. Dropped or thrown, it flies, falls, bounces
 * and rolls. Nothing here knows of situations: those come from people
 * (town.ts) doing things with things. Pure.
 */

export type ThingKind =
  // What is carried.
  | 'suitcase'
  | 'bag'
  | 'parcel'
  | 'can'
  | 'empty'
  | 'food'
  | 'wrapper'
  | 'newspaper'
  | 'flowers'
  | 'ball'
  | 'coin'
  // What stands in the street.
  | 'bench'
  | 'vending'
  | 'lamp'
  | 'tree'
  | 'light'
  | 'shelter'
  | 'kiosk'
  | 'fountain'
  | 'bin'
  | 'car'
  | 'door'
  | 'sign';

/** Who: a person of the town by number, or the player. */
export type Actor = number | 'player';

export interface KindInfo {
  portable: boolean;
  /** kg. */
  weight: number;
  /** Left on the ground, it is rubbish. */
  litter?: boolean;
  /** Something given as a present is liked. */
  gift?: number;
  /** What it costs, in shards, where it is sold. */
  price?: number;
  /** Round: rolls far, bounces high. */
  round?: boolean;
}

export const KINDS: Record<ThingKind, KindInfo> = {
  suitcase: { portable: true, weight: 16 },
  bag: { portable: true, weight: 1 },
  parcel: { portable: true, weight: 5 },
  can: { portable: true, weight: 0.4, gift: 0.5, price: 5 },
  empty: { portable: true, weight: 0.05, litter: true },
  food: { portable: true, weight: 0.3, gift: 0.4, price: 3 },
  wrapper: { portable: true, weight: 0.02, litter: true },
  newspaper: { portable: true, weight: 0.3, price: 2 },
  flowers: { portable: true, weight: 0.4, gift: 1, price: 8 },
  ball: { portable: true, weight: 0.4, round: true },
  coin: { portable: true, weight: 0.01 },
  bench: { portable: false, weight: 0 },
  vending: { portable: false, weight: 0 },
  lamp: { portable: false, weight: 0 },
  tree: { portable: false, weight: 0 },
  light: { portable: false, weight: 0 },
  shelter: { portable: false, weight: 0 },
  kiosk: { portable: false, weight: 0 },
  fountain: { portable: false, weight: 0 },
  bin: { portable: false, weight: 0 },
  car: { portable: false, weight: 0 },
  door: { portable: false, weight: 0 },
  sign: { portable: false, weight: 0 },
};

/** The name of each, in the language: as written, its reading; English is the meaning. */
type Name = string | [string, string];
const EN: Record<ThingKind, string> = {
  suitcase: 'suitcase', bag: 'shopping bag', parcel: 'parcel', can: 'drink', empty: 'empty can', food: 'food', wrapper: 'wrapper', newspaper: 'newspaper',
  flowers: 'flowers', ball: 'ball', coin: 'coin', bench: 'bench', vending: 'vending machine', lamp: 'street lamp', tree: 'tree', light: 'traffic light',
  shelter: 'bus stop', kiosk: 'kiosk', fountain: 'fountain', bin: 'bin', car: 'car', door: 'door', sign: 'sign',
};
const NAMES: Record<string, Record<ThingKind, Name>> = {
  ja: {
    suitcase: ['スーツケース', 'すーつけーす'], bag: ['買い物袋', 'かいものぶくろ'], parcel: ['荷物', 'にもつ'], can: ['飲み物', 'のみもの'], empty: ['空き缶', 'あきかん'],
    food: ['食べ物', 'たべもの'], wrapper: ['ごみ', 'ごみ'], newspaper: ['新聞', 'しんぶん'], flowers: ['花', 'はな'], ball: ['ボール', 'ぼーる'], coin: ['コイン', 'こいん'],
    bench: ['ベンチ', 'べんち'], vending: ['自動販売機', 'じどうはんばいき'], lamp: ['街灯', 'がいとう'], tree: ['木', 'き'], light: ['信号', 'しんごう'],
    shelter: ['バス停', 'ばすてい'], kiosk: ['売店', 'ばいてん'], fountain: ['噴水', 'ふんすい'], bin: ['ごみ箱', 'ごみばこ'], car: ['車', 'くるま'], door: ['ドア', 'どあ'], sign: ['看板', 'かんばん'],
  },
  zh: {
    suitcase: ['行李箱', 'xínglixiāng'], bag: ['购物袋', 'gòuwùdài'], parcel: ['包裹', 'bāoguǒ'], can: ['饮料', 'yǐnliào'], empty: ['空罐', 'kōng guàn'],
    food: ['食物', 'shíwù'], wrapper: ['垃圾', 'lājī'], newspaper: ['报纸', 'bàozhǐ'], flowers: ['花', 'huā'], ball: ['球', 'qiú'], coin: ['硬币', 'yìngbì'],
    bench: ['长椅', 'chángyǐ'], vending: ['自动售货机', 'zìdòng shòuhuòjī'], lamp: ['路灯', 'lùdēng'], tree: ['树', 'shù'], light: ['红绿灯', 'hónglǜdēng'],
    shelter: ['公交车站', 'gōngjiāo chēzhàn'], kiosk: ['小卖部', 'xiǎomàibù'], fountain: ['喷泉', 'pēnquán'], bin: ['垃圾桶', 'lājītǒng'], car: ['车', 'chē'], door: ['门', 'mén'], sign: ['招牌', 'zhāopai'],
  },
  ko: {
    suitcase: '여행 가방', bag: '장바구니', parcel: '택배', can: '음료수', empty: '빈 캔', food: '음식', wrapper: '쓰레기', newspaper: '신문', flowers: '꽃', ball: '공', coin: '동전',
    bench: '벤치', vending: '자판기', lamp: '가로등', tree: '나무', light: '신호등', shelter: '버스 정류장', kiosk: '매점', fountain: '분수', bin: '쓰레기통', car: '차', door: '문', sign: '간판',
  },
  es: {
    suitcase: 'maleta', bag: 'bolsa de la compra', parcel: 'paquete', can: 'bebida', empty: 'lata vacía', food: 'comida', wrapper: 'basura', newspaper: 'periódico', flowers: 'flores', ball: 'pelota', coin: 'moneda',
    bench: 'banco', vending: 'máquina expendedora', lamp: 'farola', tree: 'árbol', light: 'semáforo', shelter: 'parada de autobús', kiosk: 'quiosco', fountain: 'fuente', bin: 'papelera', car: 'coche', door: 'puerta', sign: 'letrero',
  },
  fr: {
    suitcase: 'valise', bag: 'sac de courses', parcel: 'colis', can: 'boisson', empty: 'canette vide', food: 'nourriture', wrapper: 'déchet', newspaper: 'journal', flowers: 'fleurs', ball: 'ballon', coin: 'pièce',
    bench: 'banc', vending: 'distributeur', lamp: 'lampadaire', tree: 'arbre', light: 'feu', shelter: 'arrêt de bus', kiosk: 'kiosque', fountain: 'fontaine', bin: 'poubelle', car: 'voiture', door: 'porte', sign: 'enseigne',
  },
  de: {
    suitcase: 'Koffer', bag: 'Einkaufstasche', parcel: 'Paket', can: 'Getränk', empty: 'leere Dose', food: 'Essen', wrapper: 'Müll', newspaper: 'Zeitung', flowers: 'Blumen', ball: 'Ball', coin: 'Münze',
    bench: 'Bank', vending: 'Automat', lamp: 'Laterne', tree: 'Baum', light: 'Ampel', shelter: 'Bushaltestelle', kiosk: 'Kiosk', fountain: 'Brunnen', bin: 'Mülleimer', car: 'Auto', door: 'Tür', sign: 'Schild',
  },
};

/** A thing's name in the language, with its meaning. Pure. */
export function thingName(kind: ThingKind, language: string): Phrase {
  const raw = NAMES[language]?.[kind];
  if (!raw) return { say: EN[kind], meaning: EN[kind] };
  const [say, reading] = typeof raw === 'string' ? [raw, undefined] : raw;
  return { say, reading, meaning: EN[kind] };
}

export interface Thing {
  id: number;
  kind: ThingKind;
  x: number;
  y: number;
  z: number;
  turn: number;
  /** Flying, falling or rolling. */
  vx: number;
  vy: number;
  vz: number;
  /** Whose it is: a person's, the player's, or nobody's (found, the city's). */
  owner: Actor | null;
  /** In someone's hands (then x, z follow them), or in a bag (`inside`). */
  heldBy: Actor | null;
  inside: number | null;
  fixed: boolean;
  /** Which of its kind: the food (an apple, bread...), a colour. */
  variant: number;
  /** Gone: drunk, eaten, delivered, thrown away, driven off. */
  gone: boolean;
  /** A door: whose home it is; a parked car: its place; a sign: its word. */
  place?: Place;
  word?: string;
  /** A bin: how full. A vending machine: how often kicked. */
  count: number;
  /** When it was last put where it is. */
  since: number;
}

const GRAVITY = 14;
const CELL = 12;

export class Things {
  readonly all: Thing[] = [];
  /** What can be carried: few, looked through often. */
  readonly portable: Thing[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly solids: CitySolids | null;

  constructor(solids: CitySolids | null = null) {
    this.solids = solids;
  }

  add(kind: ThingKind, x: number, z: number, extra: Partial<Thing> = {}): Thing {
    const thing: Thing = {
      id: this.all.length, kind, x, y: extra.y ?? groundAt(x, z), z, turn: 0, vx: 0, vy: 0, vz: 0, owner: null, heldBy: null, inside: null,
      fixed: !KINDS[kind].portable, variant: 0, gone: false, count: 0, since: 0, ...extra,
    };
    this.all.push(thing);
    if (!thing.fixed) this.portable.push(thing);
    else {
      const key = this.key(x, z);
      const here = this.grid.get(key);
      if (here) here.push(thing.id);
      else this.grid.set(key, [thing.id]);
    }
    return thing;
  }

  private key(x: number, z: number) {
    return `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  }

  /** What lies or stands within `within` m of (x, z), nearest first. Held and gone things aren't. */
  near(x: number, z: number, within: number, filter?: (t: Thing) => boolean): Thing[] {
    const found: { t: Thing; d: number }[] = [];
    const reach = Math.ceil(within / CELL);
    const [ci, cj] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        for (const id of this.grid.get(`${i},${j}`) ?? []) {
          const t = this.all[id];
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < within && !t.gone && (!filter || filter(t))) found.push({ t, d });
        }
      }
    }
    for (const t of this.loose) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < within && (!filter || filter(t))) found.push({ t, d });
    }
    return found.sort((a, b) => a.d - b.d).map((f) => f.t);
  }

  /** Portable things on the ground (not held, not in a bag, not gone). */
  get loose(): Thing[] {
    return this.portable.filter((t) => !t.gone && t.heldBy === null && t.inside === null);
  }

  /** What a bag holds. */
  contents(bag: Thing): Thing[] {
    return this.portable.filter((t) => t.inside === bag.id && !t.gone);
  }

  /** Let go of, at (x, y, z), moving so. It may land a little further. */
  release(thing: Thing, x: number, y: number, z: number, v: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }, time = 0): void {
    thing.heldBy = null;
    thing.inside = null;
    thing.x = x;
    thing.y = y;
    thing.z = z;
    thing.vx = v.x;
    thing.vy = v.y;
    thing.vz = v.z;
    thing.since = time;
  }

  /** A bag dropped hard: what was in it rolls out around it. Returns what fell out. */
  spill(bag: Thing, time: number, next: () => number): Thing[] {
    const out = this.contents(bag);
    for (const t of out) {
      const a = next() * Math.PI * 2;
      const speed = 0.8 + next() * 1.6;
      this.release(t, bag.x, bag.y + 0.2, bag.z, { x: Math.sin(a) * speed, y: 1 + next() * 1.5, z: Math.cos(a) * speed }, time);
    }
    return out;
  }

  private pruned = 0;

  /** Flying, falling and rolling, for a moment. Returns what hit something and how hard (for the town to react). */
  step(dt: number): { thing: Thing; speed: number }[] {
    const landed: { thing: Thing; speed: number }[] = [];
    // What is gone (drunk, delivered, binned) stays numbered in `all`, but isn't looked through.
    if (++this.pruned > 300) {
      this.pruned = 0;
      const kept = this.portable.filter((t) => !t.gone);
      this.portable.length = 0;
      this.portable.push(...kept);
    }
    for (const t of this.portable) {
      if (t.gone || t.heldBy !== null || t.inside !== null) continue;
      if (t.vx === 0 && t.vy === 0 && t.vz === 0) continue;
      t.vy -= GRAVITY * dt;
      let nx = t.x + t.vx * dt;
      let nz = t.z + t.vz * dt;
      if (this.solids) {
        const moved = this.solids.move(t.x, t.z, t.vx * dt, t.vz * dt, 0.1);
        // Against a wall: it bounces back.
        if (Math.abs(moved.x - nx) > 1e-3) t.vx *= -0.4;
        if (Math.abs(moved.z - nz) > 1e-3) t.vz *= -0.4;
        nx = moved.x;
        nz = moved.z;
      }
      t.x = nx;
      t.z = nz;
      t.y += t.vy * dt;
      const floor = groundAt(t.x, t.z);
      if (t.y <= floor) {
        const impact = Math.abs(t.vy);
        t.y = floor;
        const round = KINDS[t.kind].round;
        t.vy = impact > 1.2 ? impact * (round ? 0.6 : 0.25) : 0;
        // Rolling slows down, the same whatever the frame rate; a ball rolls far.
        const friction = Math.exp(-(round ? 0.9 : 9) * dt);
        t.vx *= friction;
        t.vz *= friction;
        if (impact > 2) landed.push({ thing: t, speed: impact });
        if (t.vy === 0 && Math.hypot(t.vx, t.vz) < 0.08) {
          t.vx = 0;
          t.vz = 0;
        }
        t.turn += Math.hypot(t.vx, t.vz) * dt * 2;
      }
    }
    return landed;
  }

  /** Is it in the road (a ball rolled into the street)? */
  static inRoad(t: { x: number; z: number }): boolean {
    return groundAt(t.x, t.z) < KERB / 2;
  }
}

/** What stands in the city, from its plan and places: every bench, machine, lamp, tree, door... Pure. */
export function cityThings(plan: Pick<CityPlan, 'props' | 'signs'>, places: Place[], words: string[], solids: CitySolids | null): Things {
  const things = new Things(solids);
  const fromPiece: Record<string, ThingKind> = {
    bench: 'bench', vending: 'vending', street_lamp: 'lamp', street_tree: 'tree', street_palm: 'tree', traffic_light: 'light', shelter: 'shelter', kiosk: 'kiosk', fountain: 'fountain',
  };
  plan.props.forEach((prop, k) => {
    const kind = fromPiece[prop.piece];
    if (!kind) return;
    // Only the trees by the street: those in parks are many and far.
    things.add(kind, prop.x, prop.z, { turn: prop.turn, y: prop.y });
    // A bin beside every other lamp.
    if (kind === 'lamp' && k % 2 === 0) things.add('bin', prop.x + Math.cos(prop.turn) * 0.9, prop.z - Math.sin(prop.turn) * 0.9, { turn: prop.turn });
  });
  if (words.length) {
    for (const sign of plan.signs) {
      if (sign.topic || sign.y >= 9) continue;
      things.add('sign', sign.x, sign.z, { turn: sign.turn, y: sign.y, word: words[sign.word % words.length] });
    }
  }
  for (const place of places) {
    if (place.kind === 'door') things.add('door', place.x, place.z, { turn: place.face, place });
    if (place.kind === 'parking' && place.car) things.add('car', place.car.x, place.car.z, { turn: place.car.turn, place });
  }
  return things;
}
