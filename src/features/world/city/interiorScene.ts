import type { Point } from '../../../lib/world/city/view';
import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import type { Phrase } from '../../../lib/world/city/encounters';
import { asksIn, assignSpots, counterMenu, entranceAt, freeSeat, greeting, layoutOf, whoIsInside } from '../../../lib/world/city/interior';
import type { Entrance, InteriorKind, Layout } from '../../../lib/world/city/interior';
import { describe } from '../../../lib/world/city/people/persona';
import { groundAt } from '../../../lib/world/city/walk';
import type { Thing, ThingKind } from '../../../lib/world/city/people/things';
import type { PlayerState, Town } from '../../../lib/world/city/people/town';
import { Figures } from './figures';
import type { FigureLook } from './figures';
import { Many, placed } from './pieces';
import type { Materials, Pieces } from './pieces';
import { lookOf } from './riders';

/**
 * Going into the city's buildings: a café, a restaurant, a shop, the police
 * station, the hospital, a station's hall, a home you are asked into. Each
 * kind of room is built once (src/lib/world/city/interior.ts says what is in
 * it), far from the city, with its own light, and kept; going in draws only
 * it (the city is hidden meanwhile), with whoever of the town is inside that
 * place now sitting, queueing or browsing, and whoever serves behind the
 * counter. The player's place in the town stays at the door outside.
 */

/** Where the rooms are: far below and off to the side of the city, out of everyone's way. */
const ORIGIN = new THREE.Vector3(0, -400, 4200);
/** Those inside at once, the staff and passers-by among them. */
const MOST = 40;
const FONT = 'Poppins, "Noto Sans CJK JP", "Noto Sans JP", "Noto Sans CJK KR", "Noto Sans CJK SC", sans-serif';
const HELD: Partial<Record<ThingKind, string>> = { can: 'prop_can', food: 'prop_item', flowers: 'prop_flowers', newspaper: 'prop_newspaper', bag: 'prop_bag', ball: 'prop_ball' };
const WEAR: Record<Layout['staff'][number]['wear'], Partial<FigureLook>> = {
  apron: { coat: '#5a3a28', trousers: '#23272f' },
  shop: { coat: '#3f8f86', trousers: '#23272f' },
  police: { coat: '#1f2d4d', trousers: '#1b2236' },
  nurse: { coat: '#f4f6f7', trousers: '#dfe8ea' },
  station: { coat: '#2f5fa8', trousers: '#23272f' },
};

/** Something to do inside, or at a door: told to the scene's perform as this verb. */
export interface RoomOption {
  verb: 'room';
  label: string;
  do: 'in' | 'out' | 'counter' | 'talk' | 'sit';
  entrance?: Entrance;
  id?: number;
  seat?: number;
}

/** What the scene does for the rooms: moves the player, sits them down, tells the game. */
export interface RoomHooks {
  teleport(x: number, y: number, z: number, facing: number): void;
  sit(x: number, z: number, turn: number, up: { x: number; z: number }): void;
  act(action: { kind: 'person'; id: number } | { kind: 'counter'; at: InteriorKind; name: Phrase | null } | { kind: 'extra'; id: string }): void;
  say(text: string): void;
}

export interface Rooms {
  readonly inside: boolean;
  /** The floor's height inside. */
  readonly floor: number;
  /** What the top of the screen says: where you are. */
  readonly title: string | null;
  /** At a door in the street: going in. */
  entrances(x: number, z: number, facing: number): RoomOption[];
  /** Inside: what can be done where the player stands. */
  options(x: number, z: number): RoomOption[];
  perform(option: RoomOption): void;
  /** Knocked at a home: someone who likes you asks you in (true), in the language. */
  askedIn(door: Thing, player: PlayerState): boolean;
  /** Out at once (the police, a travel): back at the door. */
  leave(): void;
  move(x: number, z: number, dx: number, dz: number, radius: number): { x: number; z: number };
  clearTo(from: Point, to: Point): number;
  /** The player, for the town: still at the door outside. */
  pin(me: PlayerState): void;
  /** Where someone's head is inside (their words go over it); null if not in here. */
  head(id: number): { x: number; y: number; z: number } | null;
  /** Whoever of the town is nearest inside, within `within` m. */
  nearest(x: number, z: number, within: number): number | null;
  update(t: number, dt: number, player: THREE.Object3D, sitting: boolean, holding: ThingKind | null, night: number): void;
}

/** A canvas with the place's name (and, at a café or a restaurant, what it sells), for the board over the counter. */
function drawBoard(canvas: HTMLCanvasElement, name: Phrase | null, lines: Phrase[], accent: string, language: string) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const { width: w, height: h } = canvas;
  g.fillStyle = '#1d2026';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = accent;
  g.lineWidth = 10;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  const title = name?.say ?? '';
  g.font = `700 ${lines.length ? 78 : 110}px ${FONT}`;
  g.fillText(title, w / 2, lines.length ? 90 : h / 2 - (name?.meaning && name.meaning !== title ? 30 : 0), w - 60);
  if (name?.meaning && name.meaning !== title) {
    g.font = `400 ${lines.length ? 34 : 44}px ${FONT}`;
    g.fillStyle = '#c8ccd4';
    g.fillText(name.reading && name.reading !== title ? `${name.reading} · ${name.meaning}` : name.meaning, w / 2, lines.length ? 150 : h / 2 + 60, w - 60);
  }
  g.font = `600 44px ${FONT}`;
  lines.forEach((l, i) => {
    g.fillStyle = '#ffe9b0';
    g.textAlign = 'left';
    g.fillText(`· ${l.say}`, 60, 215 + i * 56, w - 120);
  });
  void language;
}

export function addRooms(stage: Stage, pieces: Pieces, materials: Materials, town: Town, list: readonly Entrance[], language: string, accent: string, hooks: RoomHooks): Rooms {
  const { scene } = stage;
  const root = new THREE.Group();
  root.position.copy(ORIGIN);
  root.visible = false;
  scene.add(root);
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();

  // --- The rooms, each made the first time it is gone into. ---
  const built = new Map<InteriorKind, { group: THREE.Group; windows: THREE.MeshBasicMaterial; board: THREE.CanvasTexture; canvas: HTMLCanvasElement }>();
  const build = (layout: Layout) => {
    const made = built.get(layout.kind);
    if (made) return made;
    const group = new THREE.Group();
    root.add(group);
    const { width: w, depth: d, height: h, colours } = layout;
    const mat = (c: string, rough = 0.85) => stage.track(new THREE.MeshStandardMaterial({ color: c, roughness: rough, side: THREE.BackSide }));
    const wall = mat(colours.wall);
    // The room: a box seen from within (+x, -x, ceiling, floor, front, back).
    const shell = new THREE.Mesh(stage.track(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)), [wall, wall, mat(colours.ceiling), mat(colours.floor, 0.6), wall, wall]);
    shell.receiveShadow = false;
    group.add(shell);
    const front = (c: string, rough = 0.7) => stage.track(new THREE.MeshStandardMaterial({ color: c, roughness: rough }));
    const trim = front(colours.trim);
    const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(stage.track(new THREE.BoxGeometry(sx, sy, sz)), m);
      mesh.position.set(x, y, z);
      group.add(mesh);
      return mesh;
    };
    // Skirting, and a band of the room's colour round it.
    box(w - 0.02, 0.14, 0.04, 0, 0.07, -d / 2 + 0.02, trim);
    box(w - 0.02, 0.14, 0.04, 0, 0.07, d / 2 - 0.02, trim);
    box(0.04, 0.14, d - 0.02, -w / 2 + 0.02, 0.07, 0, trim);
    box(0.04, 0.14, d - 0.02, w / 2 - 0.02, 0.07, 0, trim);
    box(w - 0.02, 0.1, 0.03, 0, h - 0.35, -d / 2 + 0.02, trim);
    // The windows and the door in the front wall: the street's light through them.
    const windows = stage.track(new THREE.MeshBasicMaterial({ color: '#cfe3f5', toneMapped: false }));
    const doorX = layout.door.x;
    for (const x of [-w / 2 + w * 0.2, w / 2 - w * 0.2]) {
      if (Math.abs(x - doorX) < 1.8) continue;
      box(w * 0.24, 1.5, 0.04, x, 1.75, d / 2 - 0.03, windows);
      box(w * 0.24 + 0.16, 0.08, 0.08, x, 2.54, d / 2 - 0.05, trim);
      box(w * 0.24 + 0.16, 0.08, 0.08, x, 0.96, d / 2 - 0.05, trim);
    }
    box(1.3, 2.3, 0.04, doorX, 1.15, d / 2 - 0.03, windows);
    box(0.1, 2.4, 0.1, doorX - 0.7, 1.2, d / 2 - 0.06, trim);
    box(0.1, 2.4, 0.1, doorX + 0.7, 1.2, d / 2 - 0.06, trim);
    box(1.5, 0.1, 0.1, doorX, 2.4, d / 2 - 0.06, trim);
    box(0.06, 0.3, 0.06, doorX + 0.45, 1.05, d / 2 - 0.1, front('#c9ced6', 0.3));
    // A mat before the door.
    box(1.4, 0.012, 0.9, doorX, 0.006, d / 2 - 0.7, front('#3a3d44', 0.95));
    // The board over the counter: the place's name (and menu).
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const board = stage.track(new THREE.CanvasTexture(canvas));
    board.colorSpace = THREE.SRGBColorSpace;
    if (layout.board.y > 0) {
      const plane = new THREE.Mesh(stage.track(new THREE.PlaneGeometry(2.4, 1.2)), stage.track(new THREE.MeshBasicMaterial({ map: board, toneMapped: false })));
      plane.position.set(layout.board.x, layout.board.y, layout.board.z + 0.02);
      group.add(plane);
    }
    // The furniture, a draw per piece.
    const byPiece = new Map<string, Layout['furniture']>();
    for (const f of layout.furniture) byPiece.set(f.piece, [...(byPiece.get(f.piece) ?? []), f]);
    for (const [piece, items] of byPiece) {
      const many = new Many(group as unknown as THREE.Scene, pieces, materials, piece, items.length, { shadow: false });
      items.forEach((f, i) => {
        many.set(i, placed(matrix, f.x, f.y ?? 0, f.z, f.turn, f.scale ?? 1));
        many.colour(i, colour.set(f.colour ?? '#c46a3a'));
      });
      many.done();
    }
    // Its own light: soft from above, warm under the lamps.
    const hemi = new THREE.HemisphereLight(layout.kind === 'hospital' || layout.kind === 'shop' || layout.kind === 'police' ? '#ffffff' : '#fff1dc', colours.floor, 1.4);
    group.add(hemi);
    const lamps = layout.furniture.filter((f) => f.piece === 'int_lamp').slice(0, 3);
    for (const lamp of lamps.length ? lamps : [{ x: 0, z: 0 }]) {
      const light = new THREE.PointLight(layout.kind === 'cafe' || layout.kind === 'restaurant' || layout.kind === 'home' ? '#ffd9a8' : '#f4f6ff', 9, 0, 1.6);
      light.position.set(lamp.x, h - 1.3, lamp.z);
      group.add(light);
    }
    const entry = { group, windows, board, canvas };
    built.set(layout.kind, entry);
    return entry;
  };

  // --- Those inside. ---
  const figures = new Figures(root, pieces, materials, MOST);
  const cups = new Many(root as unknown as THREE.Scene, pieces, materials, 'int_cup', MOST, { moving: true, shadow: false });
  const plates = new Many(root as unknown as THREE.Scene, pieces, materials, 'int_plate', MOST, { moving: true, shadow: false });
  const heldMeshes = new Map(Object.entries(HELD).map(([kind, piece]) => [kind, new Many(root as unknown as THREE.Scene, pieces, materials, piece, 1, { moving: true, shadow: false })]));
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  /** Who each figure was last painted as: painted again only when someone else takes it. */
  const painted: string[] = [];
  const paint = (i: number, who: string, look: FigureLook) => {
    if (painted[i] === who) return;
    painted[i] = who;
    figures.paint(i, look);
  };
  for (let i = 0; i < MOST; i++) {
    cups.set(i, hidden);
    plates.set(i, hidden);
    plates.colour(i, colour.set(['#e8c27a', '#d9323a', '#f39a2b'][i % 3]));
  }

  let here: { entrance: Entrance; layout: Layout; room: ReturnType<typeof build>; since: number; greeter: number | null; staff: FigureLook[] } | null = null;
  /** Who sits where, by the town's number; when they came in (to walk from the door). */
  let spots = new Map<number, number>();
  const cameIn = new Map<number, number>();
  /** Where each is drawn now (the room's own coordinates), for talking and their words. */
  const drawnAt = new Map<number, { x: number; z: number; sitting: boolean; size: number }>();
  let playerSeat: number | null = null;
  let passers: { spot: number; look: FigureLook }[] = [];
  let pending: { entrance: Entrance; at: number; greeter: number } | null = null;
  let now = 0;
  const hiddenCity = new Map<THREE.Object3D, boolean>();
  let fog: THREE.Scene['fog'] = null;
  let playerObject: THREE.Object3D | null = null;

  const local = (x: number, z: number) => ({ x: x - ORIGIN.x, z: z - ORIGIN.z });

  const enter = (entrance: Entrance, greeter: number | null = null) => {
    const layout = layoutOf(entrance.kind);
    const room = build(layout);
    for (const [kind, r] of built) r.group.visible = kind === layout.kind;
    const menu = counterMenu(layout.kind, language).map((m) => m.name);
    drawBoard(room.canvas, entrance.name, layout.kind === 'cafe' || layout.kind === 'restaurant' ? menu : [], accent, language);
    room.board.needsUpdate = true;
    // Who serves: the same faces each time at this place, dressed for the work.
    const seed = Math.floor(Math.abs(entrance.x * 31 + entrance.z * 17));
    const staff = layout.staff.map((s, k) => ({ ...lookOf(seed + k * 57 + 11, s.wear === 'police' ? 'officer' : 'office'), ...WEAR[s.wear] }));
    here = { entrance, layout, room, since: now, greeter, staff };
    painted.length = 0;
    spots = new Map();
    cameIn.clear();
    drawnAt.clear();
    playerSeat = null;
    // Passers-by (not the town's): in the last seats, the same ones each time for this place.
    const seats = layout.spots.map((s, k) => ({ s, k })).filter(({ s }) => s.pose === 'sit').reverse();
    passers = seats.slice(0, layout.passers).filter((_, k) => (seed >> k) % 3 !== 0).map(({ k }, n) => ({ spot: k, look: lookOf(seed + n * 101 + 3) }));
    root.visible = true;
    fog = scene.fog;
    scene.fog = null;
    hooks.teleport(ORIGIN.x + layout.door.x, ORIGIN.y, ORIGIN.z + layout.door.z, Math.PI);
    if (greeter !== null) {
      const hello = greeting('home', language);
      if (hello) town.sayPhrase(greeter, hello);
    }
  };

  const leave = () => {
    if (!here) return;
    const { entrance } = here;
    here = null;
    root.visible = false;
    for (const [object, visible] of hiddenCity) object.visible = visible;
    hiddenCity.clear();
    scene.fog = fog;
    drawnAt.clear();
    const [x, z] = [entrance.x + Math.sin(entrance.out) * 0.6, entrance.z + Math.cos(entrance.out) * 0.6];
    hooks.teleport(x, groundAt(x, z), z, entrance.out);
  };

  const townName = (id: number) => town.memory[id]?.knowName ? town.people[id].persona.name.latin : describe(town.people[id].persona);

  return {
    get inside() {
      return here !== null;
    },
    floor: ORIGIN.y,
    get title() {
      if (!here) return null;
      const { entrance, layout } = here;
      const what = { cafe: 'a café', restaurant: 'a restaurant', shop: 'a shop', police: 'the police station', hospital: 'the hospital', station: 'the station', home: 'their home' }[layout.kind];
      return entrance.name ? `In ${entrance.name.say}` : `In ${what}`;
    },

    entrances(x, z, facing) {
      if (here || pending) return [];
      const e = entranceAt(list, x, z, facing);
      if (!e) return [];
      const what = { cafe: 'the café', restaurant: 'the restaurant', shop: 'the shop', police: 'the police station', hospital: 'the hospital', station: 'the station', home: 'the house' }[e.kind];
      const name = e.name ? (e.name.meaning && e.name.meaning !== e.name.say && e.kind !== 'station' ? `${e.name.say} (${e.name.meaning})` : e.name.say) : null;
      return [{ verb: 'room', do: 'in', entrance: e, label: name ? `Go into ${what}: ${name}` : `Go into ${what}` }];
    },

    options(x, z) {
      if (!here) return [];
      const { layout } = here;
      const p = local(x, z);
      const out: (RoomOption & { d: number })[] = [];
      const dDoor = Math.hypot(p.x - layout.door.x, p.z - layout.door.z);
      if (dDoor < 1.7) out.push({ verb: 'room', do: 'out', label: 'Go out', d: dDoor });
      if (layout.counter) {
        const dc = Math.hypot(p.x - layout.counter.x, p.z - layout.counter.z);
        const label = layout.counter.does === 'ticket' ? 'Buy a train ticket' : layout.counter.does === 'ask' ? (layout.kind === 'police' ? 'Ask at the front desk' : 'Ask at reception') : layout.kind === 'shop' ? 'Buy something at the till' : 'Order at the counter';
        if (dc < 1.7) out.push({ verb: 'room', do: 'counter', label, d: dc - 0.3 });
      }
      const id = this.nearest(x, z, 2.3);
      if (id !== null) {
        const at = drawnAt.get(id)!;
        out.push({ verb: 'room', do: 'talk', id, label: `Talk to ${townName(id)}`, d: Math.hypot(at.x - p.x, at.z - p.z) - 0.2 });
      }
      const taken = new Set([...spots.values(), ...passers.map((q) => q.spot)]);
      const seat = freeSeat(layout, p.x, p.z, 1.3, taken);
      if (seat !== null) out.push({ verb: 'room', do: 'sit', seat, label: 'Sit down', d: Math.hypot(layout.spots[seat].x - p.x, layout.spots[seat].z - p.z) + 0.2 });
      return out.sort((a, b) => a.d - b.d).map(({ d: _, ...o }) => o);
    },

    perform(option) {
      switch (option.do) {
        case 'in':
          if (option.entrance) enter(option.entrance);
          break;
        case 'out':
          leave();
          break;
        case 'counter': {
          if (!here) break;
          const { entrance, layout } = here;
          if (layout.counter?.does === 'ticket' && entrance.civic) hooks.act({ kind: 'extra', id: `station:${entrance.civic}` });
          else hooks.act({ kind: 'counter', at: layout.kind, name: entrance.name });
          break;
        }
        case 'talk':
          if (option.id !== undefined) hooks.act({ kind: 'person', id: option.id });
          break;
        case 'sit': {
          if (!here || option.seat === undefined) break;
          const s = here.layout.spots[option.seat];
          playerSeat = option.seat;
          // Up again behind the chair, away from the table.
          hooks.sit(ORIGIN.x + s.x, ORIGIN.z + s.z, s.turn, { x: ORIGIN.x + s.x - Math.sin(s.turn) * 0.75, z: ORIGIN.z + s.z - Math.cos(s.turn) * 0.75 });
          break;
        }
      }
    },

    askedIn(door, player) {
      if (!door.place || here || pending) return false;
      const home = door.place;
      const resident = whoIsInside(town.people, home).find((id) => town.people[id].home.id === home.id && town.people[id].leader === null);
      if (resident === undefined || !asksIn(town.opinion(resident, player.district))) return false;
      town.events.push({ kind: 'sound', sound: 'knock', x: door.x, z: door.z });
      const hello = greeting('home', language)!;
      hooks.say(`${hello.say}${hello.meaning !== hello.say ? ` (${hello.meaning})` : ''}`);
      pending = { entrance: { kind: 'home', place: home, civic: null, name: null, x: home.x, z: home.z, out: home.face + Math.PI }, at: now + 1.4, greeter: resident };
      return true;
    },

    leave,

    move(x, z, dx, dz, radius) {
      if (!here) return { x, z };
      const { layout } = here;
      const hits = (px: number, pz: number) => {
        const p = local(px, pz);
        if (Math.abs(p.x) > layout.width / 2 - radius || Math.abs(p.z) > layout.depth / 2 - radius) return true;
        return layout.solids.some((s) => Math.abs(p.x - s.x) < s.w / 2 + radius && Math.abs(p.z - s.z) < s.d / 2 + radius);
      };
      // Stuck (just stood up into something): let them out.
      if (hits(x, z)) return { x: x + dx, z: z + dz };
      if (!hits(x + dx, z + dz)) return { x: x + dx, z: z + dz };
      if (!hits(x + dx, z)) return { x: x + dx, z };
      if (!hits(x, z + dz)) return { x, z: z + dz };
      return { x, z };
    },

    clearTo(from, to) {
      if (!here) return 1;
      const { layout } = here;
      let k = 1;
      const clip = (a: number, b: number, lo: number, hi: number) => {
        if (b > hi && b !== a) k = Math.min(k, Math.max(0, (hi - a) / (b - a)));
        if (b < lo && b !== a) k = Math.min(k, Math.max(0, (lo - a) / (b - a)));
      };
      const m = 0.3;
      clip(from.x - ORIGIN.x, to.x - ORIGIN.x, -layout.width / 2 + m, layout.width / 2 - m);
      clip(from.z - ORIGIN.z, to.z - ORIGIN.z, -layout.depth / 2 + m, layout.depth / 2 - m);
      clip(from.y - ORIGIN.y, to.y - ORIGIN.y, 0.3, layout.height - m);
      return k;
    },

    pin(me) {
      if (!here) return;
      me.x = here.entrance.x;
      me.z = here.entrance.z;
      me.speed = 0;
      me.roadSince = null;
    },

    head(id) {
      const at = here && drawnAt.get(id);
      if (!at) return null;
      return { x: ORIGIN.x + at.x, y: ORIGIN.y + (at.sitting ? 1.3 : 1.75) * at.size, z: ORIGIN.z + at.z };
    },

    nearest(x, z, within) {
      const p = local(x, z);
      let best: number | null = null;
      let bestD = within;
      for (const [id, at] of drawnAt) {
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        if (d < bestD) [best, bestD] = [id, d];
      }
      return best;
    },

    update(t, dt, player, sitting, holding, night) {
      now = t;
      playerObject = player;
      if (pending && t >= pending.at) {
        const { entrance, greeter } = pending;
        pending = null;
        enter(entrance, greeter);
      }
      if (!here) return;
      // The city, hidden while inside: all but the room and the player.
      for (const child of scene.children) {
        if (child === root || child === playerObject) continue;
        if (!hiddenCity.has(child)) hiddenCity.set(child, child.visible);
        child.visible = false;
      }
      const { layout, entrance, room } = here;
      room.windows.color.set(night > 0.5 ? '#26324d' : night > 0.2 ? '#e6a877' : '#cfe3f5');
      if (!sitting) playerSeat = null;
      // Who is in here now, and where.
      const ids = entrance.place ? whoIsInside(town.people, entrance.place) : [];
      const taken = new Set(passers.map((q) => q.spot));
      if (playerSeat !== null) taken.add(playerSeat);
      const before = spots;
      spots = assignSpots(layout, ids, before, taken);
      for (const id of spots.keys()) if (!before.has(id) && !cameIn.has(id)) cameIn.set(id, t - here.since < 0.5 ? -1 : t);
      for (const id of [...cameIn.keys()]) if (!spots.has(id)) cameIn.delete(id);
      drawnAt.clear();
      const p = local(player.position.x, player.position.z);
      let i = 0;
      let cup = 0;
      // Who serves.
      layout.staff.forEach((s, k) => {
        if (i >= MOST) return;
        const look = here!.staff[k];
        paint(i, `staff${k}`, look);
        let { x, z, turn } = s;
        let stride = 0;
        // A waiter, a nurse: about the room now and then.
        if (k > 0 && (layout.kind === 'restaurant' || layout.kind === 'hospital')) {
          const a = t * 0.22 + k;
          const span = layout.kind === 'restaurant' ? { x: 1.6, z: 1.0, cx: -0.6, cz: 1.0 } : { x: 0.4, z: 1.4, cx: -4.6, cz: -2.3 };
          x = span.cx + Math.sin(a) * span.x;
          z = span.cz + Math.sin(a * 2) * span.z;
          turn = Math.atan2(Math.cos(a) * span.x, Math.cos(a * 2) * 2 * span.z);
          stride = Math.sin(t * 6 + k);
        } else if (Math.hypot(p.x - x, p.z - z) < 4) turn = Math.atan2(p.x - x, p.z - z);
        figures.place(i++, null, x, 0, z, turn, look, { stride, right: layout.kind === 'cafe' && k === 0 ? -0.5 + Math.max(0, Math.sin(t * 0.7)) * -0.6 : undefined });
      });
      // Passers-by, sitting.
      for (const q of passers) {
        if (i >= MOST) break;
        const s = layout.spots[q.spot];
        paint(i, `passer${q.spot}`, q.look);
        figures.place(i++, null, s.x, 0.45, s.z, s.turn, q.look, { sitting: true, left: -0.4, right: Math.sin(t * 0.3 + q.spot) > 0.6 ? -2.5 : -0.4, rightShort: Math.sin(t * 0.3 + q.spot) > 0.6 });
      }
      // The town's.
      for (const [id, k] of spots) {
        if (i >= MOST) break;
        const person = town.people[id];
        const look = person.persona.look;
        const s = layout.spots[k];
        const talking = person.heldUntil > town.now;
        let { x, z, turn } = s;
        let sitting2 = s.pose === 'sit';
        let stride = 0;
        // Just come in: from the door to their spot. The one who asked you in waits by the door a moment first, then goes.
        const greets = here.greeter === id;
        const from = greets ? { x: layout.door.x + 0.6, z: layout.door.z - 1.6 } : layout.door;
        const came = greets ? here.since + 5 : cameIn.get(id) ?? -1;
        const walked = came < 0 ? Infinity : (t - came) * 1.3;
        const way = Math.hypot(s.x - from.x, s.z - from.z);
        if (greets && t < came) {
          [x, z, sitting2] = [from.x, from.z, false];
          turn = Math.atan2(p.x - x, p.z - z);
        } else if (walked < way && !talking) {
          const f = walked / way;
          x = from.x + (s.x - from.x) * f;
          z = from.z + (s.z - from.z) * f;
          turn = Math.atan2(s.x - from.x, s.z - from.z);
          sitting2 = false;
          stride = Math.sin(t * 7 + id);
        } else if (talking && !sitting2) turn = Math.atan2(p.x - x, p.z - z);
        paint(i, `town${id}`, look);
        const sip = sitting2 && s.table && Math.sin(t * 0.5 + id * 1.7) > 0.75;
        const reach = s.pose === 'browse' && !talking && Math.sin(t * 0.6 + id) > 0.4;
        figures.place(i++, null, x, sitting2 ? 0.45 : 0, z, turn, look, {
          sitting: sitting2,
          stride,
          left: sitting2 ? -0.45 : reach ? -1.3 : undefined,
          right: sip ? -2.5 : sitting2 ? -0.45 : talking ? -0.4 + Math.sin(t * 3 + id) * 0.25 : undefined,
          rightShort: !!sip,
          lean: reach ? 0.08 : 0,
        });
        drawnAt.set(id, { x, z, sitting: sitting2, size: look.size });
        // Their cup (a café) or plate (a restaurant) on the table.
        if (sitting2 && s.table && cup < MOST) {
          const t2 = s.table;
          const cafe = layout.kind !== 'restaurant';
          (cafe ? cups : plates).set(cup, placed(matrix, t2.x, t2.y, t2.z, 0));
          (cafe ? plates : cups).set(cup, hidden);
          cup++;
        }
      }
      for (; i < MOST; i++) figures.hide(i);
      for (let k = cup; k < MOST; k++) {
        cups.set(k, hidden);
        plates.set(k, hidden);
      }
      figures.done();
      cups.done();
      plates.done();
      // What the player holds, in their right hand.
      for (const [kind, many] of heldMeshes) {
        if (kind !== holding) {
          many.set(0, hidden);
        } else {
          const turn = player.rotation.y;
          const hx = p.x - Math.cos(turn) * 0.3 + Math.sin(turn) * 0.12;
          const hz = p.z + Math.sin(turn) * 0.3 + Math.cos(turn) * 0.12;
          const hy = player.position.y - ORIGIN.y + (sitting ? 0.55 + 0.42 : 0.82);
          many.set(0, placed(matrix, hx, hy, hz, turn));
        }
        many.done();
      }
      void dt;
    },
  };
}
