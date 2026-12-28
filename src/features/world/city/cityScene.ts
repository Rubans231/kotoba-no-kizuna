import * as THREE from 'three';
import { STYLES, signWords } from '../../../lib/world/city/styles';
import { KERB } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { CitySolids, groundAt, heading } from '../../../lib/world/city/walk';
import type { SceneFactory } from '../../scene3d/Scene3D';
import type { WorldPerson, WorldStatus } from '../worldScene';
import { makeAtmosphere } from './atmosphere';
import type { Hour } from './atmosphere';
import { companionInWorld } from '../cast/companion';
import { SEAT_AHEAD, SEAT_DROP, makeFigure } from '../cast/figure';
import { View, lookAt, shownAt } from '../../../lib/world/city/view';
import { FACING, JOG, SPRINT, WALK, move } from '../cast/locomotion';
import { Cutout } from './cutout';
import { addExtras } from './extras';
import type { ExtraOption, SceneExtras } from './extras';
import { addBridges, addBuildings } from './facade';
import { addLife } from './life';
import { addTownsfolk } from './people';
import { addRiders } from './riders';
import { addRooms } from './interiorScene';
import type { RoomOption } from './interiorScene';
import { entrances } from '../../../lib/world/city/interior';
import type { InteriorKind } from '../../../lib/world/city/interior';
import { signPhrase } from '../../../lib/world/city/encounters';
import type { Phrase } from '../../../lib/world/city/encounters';
import { Bubbles } from './bubbles';
import type { CitySound } from './sound';
import { describe } from '../../../lib/world/city/people/persona';
import type { PlayerState, Town, TownEvent } from '../../../lib/world/city/people/town';
import { direct } from '../../../lib/world/city/people/director';
import { heldOptions, optionsAt } from '../../../lib/world/city/people/verbs';
import type { Option } from '../../../lib/world/city/people/verbs';
import { thingName } from '../../../lib/world/city/people/things';
import type { ThingKind } from '../../../lib/world/city/people/things';
import { helpReply } from '../../../lib/world/city/people/talk';
import { random } from '../../../lib/world/random';
import { Many, loadPieces, makeMaterials, placed } from './pieces';
import type { Shared } from './pieces';
import { addSigns } from './signs';
import { addStreets } from './streets';

/**
 * The demo city, put together: what src/lib/world/city/ planned, drawn and
 * alive, the main character in third person, and the companions. Leaving
 * the page frees all of it on the graphics card, for the language model.
 */

/** What the game (Play.tsx) is told the player does; the rest the scene does with the town. */
export type CityAction =
  | { kind: 'talk'; id: string; name: string }
  /** Someone of the town, by their number: stopped to talk (or answered). */
  | { kind: 'person'; id: number }
  | { kind: 'buy'; from: 'vending' | 'kiosk' }
  | { kind: 'read'; text: string }
  /** Drank or ate what they held. */
  | { kind: 'used'; was: ThingKind }
  /** The bus they waited for is here. */
  | { kind: 'bus' }
  | { kind: 'note'; text: string; title?: string }
  /** Caught by the police: to the station, with a fine. */
  | { kind: 'arrested'; fine: number }
  /** Hit by a car, or knocked out in a fight: to the hospital. */
  | { kind: 'hospital'; why?: 'car' | 'fight' }
  /** Shards taken from someone's pocket. */
  | { kind: 'stole'; amount: number }
  | { kind: 'sit' }
  | { kind: 'stand' }
  /** At the counter inside (interiorScene.ts): to buy, or to ask. */
  | { kind: 'counter'; at: InteriorKind; name: Phrase | null }
  /** Something of the map's or the phone's (extras.ts): a station, the cab... */
  | { kind: 'extra'; id: string };

/** Something the player can do now, with its key. */
export interface Offer {
  key: string;
  label: string;
}

export interface CityStatus extends WorldStatus {
  x: number;
  z: number;
  /** What E would do now, and its words for the prompt. */
  action: Offer | null;
  /** What else can be done with it (1, 2, 3...). */
  more: Offer[];
  /** What the player holds, and what can be done with it. */
  held: { name: string; offers: Offer[] } | null;
  /** A word on what just happened ("Clang.", "No one answers."). */
  flash: string | null;
  /** The player's health, 0 to 1 (shown when hurt). */
  health: number;
  /** The district the player is in, by its place in plan.districts. */
  district: number | null;
  /** The way the camera looks, for the map: radians, 0 is south (+z). */
  looking: number;
}

export interface CitySceneParams {
  plan: CityPlan;
  language: string;
  topics: string[];
  companion: { name: string; characterId: string; sprite: string | null } | null;
  people: WorldPerson[];
  hour: Hour;
  /** Go there; a new object each time. */
  travel: { x: number; z: number } | null;
  /** Where the quest beacon stands, if anywhere. */
  target: { x: number; z: number } | null;
  /** Walking, instead of jogging (C). */
  walking: boolean;
  /** Running faster until then (Date.now()): a drink from a machine. */
  boostUntil: number;
  /** The people of the city (src/lib/world/city/people/), and what the player does with them. */
  town: Town;
  player: PlayerState;
  /** Their voices and footsteps, if sound can play. */
  sound: CitySound | null;
  /** Someone's name, if the player knows it. */
  nameOf: (id: number) => string | null;
  /** Something happened to someone (helped, arrived): for the game. */
  onTownEvent: (event: TownEvent) => void;
  onStatus: (status: CityStatus) => void;
  /** E on what is near (CityStatus.action); talking to a passer-by has already stopped them. */
  onAction: (action: CityAction) => void;
  onKey: (key: 'map' | 'hour' | 'walk') => void;
  /** What the map and the phone add (extras.ts): nameplates, the cab, a companion out with you. */
  extras?: SceneExtras;
  /** Where to start, instead of the spawn (where the player left off): no flight in. */
  start?: { x: number; z: number; facing: number } | null;
}

const JUMP = 6.2;
const GRAVITY = 17;
const RADIUS = 0.35;
const TALK_DISTANCE = 3.4;
const BOOST = 1.4;
const INTRO_S = 4;
const KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' ', 'e', 'm', 't', 'u', 'q', 'f', 'g', 'v', 'r', 'c', '1', '2', '3', '4']);
/** A punch, out and back, s. */
const PUNCH_S = 0.35;
/** A wave, up, to and fro, and down, s. */
const WAVE_S = 1.9;
/** What is held up in one hand; a parcel in both arms, and luggage hangs. */
const HELD_UP = new Set<ThingKind>(['can', 'empty', 'food', 'wrapper', 'newspaper', 'flowers', 'ball']);
/** How often the director may have something happen around the player, s. */
const DIRECT_EVERY = 6;
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export const createCityScene: SceneFactory<CitySceneParams> = async (stage, initial) => {
  let params = initial;
  const { plan } = initial;
  const style = STYLES[plan.style];
  const { scene, camera, renderer } = stage;
  camera.fov = 55;
  camera.near = 0.25;
  camera.far = 2600;
  camera.updateProjectionMatrix();
  renderer.info.autoReset = false;

  const [pieces, hero] = await Promise.all([loadPieces(stage), makeFigure(stage, 'hero', style.accents[0])]);
  const shared: Shared = { time: { value: 0 }, night: { value: 0 } };
  const materials = makeMaterials(style.accents[0]);

  addBuildings(stage, pieces, materials, shared, plan.buildings, { shadows: true });
  addBuildings(stage, pieces, materials, shared, plan.skyline, { shadows: false });
  addBridges(stage, materials, plan.bridges);
  // Rings of light turning round the tower in the middle.
  const centre = plan.buildings.find((b) => b.x === 0 && b.h === style.centre.height);
  const halos = [0.36, 0.58, 0.8].map((up, i) => {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(22 - i * 2, 0.32, 6, 72).rotateX(Math.PI / 2), materials.of('neon'));
    halo.position.set(centre?.x ?? 0, style.centre.height * up, centre?.z ?? 0);
    scene.add(halo);
    return halo;
  });
  const streets = addStreets(stage, plan, materials, shared);
  addSigns(stage, shared, plan.signs, signWords(plan.style, initial.language), initial.topics);

  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const tops = plan.buildings.flatMap((b) => {
    if (!b.top) return [];
    // As big as the roof it stands on.
    const roof = Math.min(b.w, b.d) * (b.body === 'body_setback' ? 0.42 : b.body === 'body_taper' ? 0.55 : b.body === 'body_twist' || b.body === 'body_bulge' ? 0.6 : 1);
    const span = { crown_spire: 7, crown_halo: 15, roof_units: 9, roof_garden: 9, roof_pad: 12 }[b.top];
    return [{ piece: b.top as string, x: b.x, y: b.h, z: b.z, turn: 0, scale: Math.min(1.6, roof / span), colour: undefined }];
  });
  const byPiece = new Map<string, CityPlan['props']>();
  for (const prop of [...plan.props, ...tops]) {
    const list = byPiece.get(prop.piece);
    if (list) list.push(prop);
    else byPiece.set(prop.piece, [prop]);
  }
  for (const [piece, list] of byPiece) {
    const many = new Many(scene, pieces, materials, piece, list.length);
    list.forEach((prop, i) => {
      many.set(i, placed(matrix, prop.x, prop.y, prop.z, prop.turn, prop.scale));
      many.colour(i, colour.set(prop.colour ?? '#7a9a68'));
    });
    many.done();
  }

  const life = addLife(stage, plan, pieces, materials, shared, plan.density);
  const { town } = initial;
  const folk = addTownsfolk(stage, town, pieces, materials);
  const riders = addRiders(stage, pieces, materials, life.cars, town, plan.seed);
  const bubbles = new Bubbles(renderer.domElement.parentElement ?? document.body, initial.language);
  let nightNow = 0;
  const atmosphere = makeAtmosphere(stage, shared, initial.hour, (night) => {
    nightNow = night;
    materials.setNight(night);
    streets.setNight(night);
    life.setNight(night);
  });

  // --- You, and who is with you. ---
  const solids = new CitySolids(plan);
  const player = hero.root;
  player.position.set(plan.spawn.x, KERB, plan.spawn.z);
  player.rotation.y = Math.PI;
  if (initial.start) {
    player.position.set(initial.start.x, groundAt(initial.start.x, initial.start.z), initial.start.z);
    player.rotation.y = initial.start.facing;
  }
  scene.add(player);
  const extras = initial.extras ? addExtras(stage, pieces, materials, initial.extras, solids, initial.language, style.accents[1], life.cars) : null;
  const companion = initial.companion ? companionInWorld(stage, initial.companion, style.accents[1], (sprite) => new Cutout(stage, sprite, style.accents[1]), () => player.position) : null;
  const besideYou = () => companion?.root.position.set(player.position.x - 1.4, groundAt(player.position.x, player.position.z), player.position.z + 0.8);
  if (companion) besideYou();
  // --- What can be done: with anyone and anything near (verbs.ts); and the quest's beacon. ---
  const beacon = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 70, 24, 1, true).translate(0, 35, 0),
    new THREE.MeshBasicMaterial({ color: style.accents[0], transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.5, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: style.accents[0], transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
  );
  ring.position.y = 0.06;
  beacon.add(beam, ring);
  beacon.visible = false;
  scene.add(beacon);
  /** Sitting there; `up`: where standing up puts you (behind a chair inside). */
  let seat: { x: number; z: number; turn: number; up?: { x: number; z: number } } | null = null;
  /** Getting up: where they step to. */
  let leaving: { x: number; z: number } | null = null;
  /** What E (and 1, 2...) would do now. */
  let options: (Option | ExtraOption | RoomOption | { verb: 'companion' | 'stand'; label: string })[] = [];
  /** Who came up to the player and waits for an answer. */
  let invited: number | null = null;
  let flash: { text: string; until: number } | null = null;
  const say = (text: string) => (flash = { text, until: now + 3 });
  const mine = () => params.player;

  /** Does an option: with the town, or told to the game. */
  const perform = (option: (typeof options)[number]) => {
    if (option.verb === 'stand') return standUp();
    if (option.verb === 'room') return rooms.perform(option as RoomOption);
    if (option.verb === 'extra') return params.onAction({ kind: 'extra', id: (option as ExtraOption).id });
    if (option.verb === 'companion') {
      if (near) params.onAction({ kind: 'talk', id: near.id, name: near.name });
      return;
    }
    const me = mine();
    const { target } = option as Option;
    const thing = target.kind === 'thing' ? town.things.all[target.id] : null;
    switch (option.verb) {
      case 'talk':
        if (target.kind === 'person') {
          if (invited === target.id) invited = null;
          params.onAction({ kind: 'person', id: target.id });
        }
        break;
      case 'give':
        if (target.kind === 'person') {
          const result = town.handTo(me, target.id);
          town.sayPhrase(target.id, result.phrase);
        }
        break;
      case 'carry':
        if (target.kind === 'person') {
          const answer = town.offerCarry(me, target.id);
          town.sayPhrase(target.id, helpReply(params.language, answer, town.people[target.id].persona.seed));
        }
        break;
      case 'pet':
        if (target.kind === 'person') town.pet(me, target.id);
        break;
      case 'pickUp':
        if (thing) town.pickUp(me, thing);
        break;
      case 'pickpocket':
        if (target.kind === 'person') {
          const got = town.pickpocket(me, target.id);
          say(got > 0 ? `You slip ${got} shards from their pocket.` : 'Caught!');
        }
        break;
      case 'kick':
      case 'shake': {
        if (!thing) break;
        const what = town.kick(me, thing);
        if (what) say(what);
        break;
      }
      case 'bin':
        if (thing) town.bin(me, thing);
        break;
      case 'buy':
        if (thing) params.onAction({ kind: 'buy', from: thing.kind === 'kiosk' ? 'kiosk' : 'vending' });
        break;
      case 'sit':
        if (thing) {
          // A bench faces its `turn` (its back is behind): sit on the seat, facing out.
          seat = { x: thing.x + Math.sin(thing.turn) * SEAT_AHEAD, z: thing.z + Math.cos(thing.turn) * SEAT_AHEAD, turn: thing.turn, up: { x: thing.x + Math.sin(thing.turn) * 0.9, z: thing.z + Math.cos(thing.turn) * 0.9 } };
          velocity.set(0, 0);
          params.onAction({ kind: 'sit' });
        }
        break;
      case 'read':
        if (thing?.word) params.onAction({ kind: 'read', text: thing.word });
        break;
      case 'knock':
        if (thing) {
          // Someone at home who likes you asks you in (interiorScene.ts).
          if (rooms.askedIn(thing, me)) break;
          const what = town.knock(me, thing);
          if (what) say(what);
        }
        break;
      case 'waitBus':
        if (thing) {
          town.waitForBus(me, thing);
          say('You wait for the bus…');
        }
        break;
      case 'wish':
        if (thing) {
          town.wish(me, thing);
          say('You toss a coin in, and make a wish.');
        }
        break;
      case 'look':
        if (thing) say(thing.kind === 'car' ? 'A parked car. Locked.' : thing.kind === 'light' ? 'A traffic light: wait for the green to cross.' : thing.kind === 'lamp' ? 'A street lamp.' : `A ${thingName(thing.kind, 'en').meaning}.`);
        break;
    }
  };
  const standUp = () => {
    if (!seat) return;
    // Up, and a step forward, off the bench.
    leaving = seat.up ?? { x: seat.x + Math.sin(seat.turn) * 0.9, z: seat.z + Math.cos(seat.turn) * 0.9 };
    seat = null;
  };
  /** What can be done now: standing up, a companion, whoever waits for an answer, then whatever is faced. */
  const whatIsNear = (): typeof options => {
    if (seat) return [{ verb: 'stand', label: 'Stand up' }];
    if (rooms.inside) return rooms.options(player.position.x, player.position.z);
    const me = mine();
    if (near) return [{ verb: 'companion', label: `Talk to ${near.name}` }];
    if (invited !== null) {
      const p = town.people[invited];
      if (p.request && Math.hypot(p.x - me.x, p.z - me.z) < 4) return [{ verb: 'talk', target: { kind: 'person', id: invited }, label: `Answer ${params.nameOf(invited) ?? describe(p.persona)}` }];
      invited = null;
    }
    return optionsAt(town, me, params.language, params.nameOf);
  };
  /** A punch at whoever is right in front (or at the air). */
  let punchAt = -10;
  let waveAt = -10;
  const punch = () => {
    if (now - punchAt < PUNCH_S + 0.15 || seat) return;
    punchAt = now;
    // Inside, the people of the street (whom the town puts at the door) are out of reach.
    if (rooms.inside) return;
    const me = mine();
    const id = town.nearest(me.x, me.z, 1.6);
    if (id === null) return;
    const p = town.people[id];
    const ahead = ((p.x - me.x) * Math.sin(me.facing) + (p.z - me.z) * Math.cos(me.facing)) / Math.max(0.01, Math.hypot(p.x - me.x, p.z - me.z));
    if (ahead > 0.3) town.punch(me, id);
  };
  /** What the player does with what they hold. */
  const withHeld = (verb: 'use' | 'drop' | 'throw' | 'give') => {
    const me = mine();
    if (me.holding === null) return;
    if (rooms.inside && (verb === 'drop' || verb === 'throw')) return say('Not in here.');
    if (rooms.inside && verb === 'give') {
      const id = rooms.nearest(player.position.x, player.position.z, 2.6);
      if (id === null) return say('No one to give it to.');
      return town.sayPhrase(id, town.handTo(me, id).phrase);
    }
    if (verb === 'use') {
      const was = town.consume(me);
      if (was) params.onAction({ kind: 'used', was });
      else {
        const kind = town.things.all[me.holding].kind;
        say(kind === 'newspaper' ? 'You read the headlines.' : kind === 'flowers' ? 'They smell lovely.' : 'Nothing to do with it.');
      }
    } else if (verb === 'give') {
      const id = town.nearest(me.x, me.z, 2.6);
      if (id === null) return say('No one to give it to.');
      town.sayPhrase(id, town.handTo(me, id).phrase);
    } else town.putDown(me, verb === 'throw');
  };

  // --- Inside the buildings (interiorScene.ts): the rooms, and going in and out. ---
  const teleport = (x: number, y: number, z: number, facing: number) => {
    seat = leaving = null;
    player.position.set(x, y, z);
    height = y;
    airborne = false;
    velocity.set(0, 0);
    player.rotation.y = facing;
    view.yaw = facing + Math.PI;
    intro = INTRO_S;
    sight.reset();
  };
  const rooms = addRooms(stage, pieces, materials, town, entrances(town.places, town.civic, (word) => signPhrase(word, initial.language)), initial.language, style.accents[0], {
    teleport,
    sit: (x, z, turn, up) => {
      seat = { x, z, turn, up };
      velocity.set(0, 0);
      params.onAction({ kind: 'sit' });
    },
    act: (action) => params.onAction(action),
    say: (text) => say(text),
  });

  const people = initial.people.flatMap((person) => {
    const cutout = companionInWorld(stage, person, style.accents[0], (sprite) => new Cutout(stage, sprite, style.accents[0]), () => player.position);
    if (!cutout) return [];
    cutout.root.position.set(person.x, groundAt(person.x, person.z), person.z);
    return [{ person, cutout }];
  });

  // --- Keys and mouse. ---
  const keys = new Set<string>();
  const view = { yaw: initial.start ? initial.start.facing + Math.PI : 0, pitch: -0.1, distance: 5.6, wanted: 5.6, lastDragged: -10 };
  let near: { id: string; name: string } | null = null;
  let jump = false;
  let intro = initial.start ? INTRO_S : 0;
  let now = 0;
  const isTyping = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (!KEYS.has(key)) return;
    event.preventDefault();
    intro = INTRO_S;
    params.sound?.wake();
    keys.add(key);
    if (event.repeat) return;
    if (key === ' ') jump = true;
    else if (key === 'e' && options[0]) perform(options[0]);
    else if (key >= '1' && key <= '4' && options[Number(key)]) perform(options[Number(key)]);
    else if (key === 'u') withHeld('use');
    else if (key === 'q') withHeld('drop');
    else if (key === 'f') withHeld('throw');
    else if (key === 'g') withHeld('give');
    else if (key === 'r') punch();
    else if (key === 'v') {
      town.wave(mine());
      waveAt = now;
      say('You wave.');
    }
    else if (key === 'm') params.onKey('map');
    else if (key === 't') params.onKey('hour');
    else if (key === 'c') params.onKey('walk');
  };
  const onKeyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
  const onBlur = () => keys.clear();
  const canvas = renderer.domElement;
  let dragging: { id: number; x: number; y: number } | null = null;
  const onPointerDown = (event: PointerEvent) => {
    dragging = { id: event.pointerId, x: event.clientX, y: event.clientY };
    params.sound?.wake();
    intro = INTRO_S;
    // A button clicked before would take Space as a click.
    (document.activeElement as HTMLElement | null)?.blur();
    canvas.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (dragging?.id !== event.pointerId) return;
    view.yaw -= (event.clientX - dragging.x) * 0.0048;
    view.pitch = THREE.MathUtils.clamp(view.pitch + (event.clientY - dragging.y) * 0.004, -0.62, 1.3);
    view.lastDragged = now;
    dragging.x = event.clientX;
    dragging.y = event.clientY;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (dragging?.id === event.pointerId) dragging = null;
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    view.wanted = THREE.MathUtils.clamp(view.wanted * (1 + Math.sign(event.deltaY) * 0.12), 1.4, 18);
  };
  const onMenu = (event: Event) => event.preventDefault();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onMenu);
  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';

  const districtAt = () => {
    const i = plan.districts.findIndex((d) => Math.hypot(d.x - player.position.x, d.z - player.position.z) < 34);
    return i < 0 ? null : i;
  };

  // --- Every frame. ---
  const velocity = new THREE.Vector2();
  const target = new THREE.Vector3();
  const sight = new View();
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const right = new THREE.Vector3();
  // Down the avenue beside the square, so that no tower is in the way.
  const introFrom = new THREE.Vector3(39, 105, 205);
  const introBend = new THREE.Vector3(39, 14, 22);
  const bent = new THREE.Vector3();
  const introAim = new THREE.Vector3(0, 90, -20);
  const aim2 = new THREE.Vector3();
  let height = KERB;
  /** How far they have sat down, 0 to 1. */
  let sat = 0;
  let rising = 0;
  let airborne = false;
  let frames = 0;
  let since = 0;
  let lastDirect = 0;
  let lastHit = -100;
  /** The camera shaken (hit), fading. */
  let shake = 0;
  let lastHappened = -100;
  const directing = random(plan.seed ^ 0x5eed);
  const onRoad: { x: number; z: number }[] = [];
  /** How far each has walked since their last footstep, and the player. */
  const walked = new Float32Array(town.people.length);
  let playerWalked = 0;
  const lens = camera.position;
  const head = (id: number) => {
    if (rooms.inside) return rooms.head(id);
    const p = town.people[id];
    if (!p || p.pose === 'hidden') return null;
    return { x: p.x, y: groundAt(p.x, p.z) + p.persona.look.size * 1.72 - (p.pose === 'sit' ? 0.42 : p.pose === 'crouch' ? 0.4 : 0), z: p.z };
  };

  stage.onFrame((t, dt) => {
    now = t;
    shared.time.value = t;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);

    // The way you go, from where the camera looks.
    const forward = Number(keys.has('w') || keys.has('arrowup')) - Number(keys.has('s') || keys.has('arrowdown'));
    const strafe = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const going = forward !== 0 || strafe !== 0;
    // Sitting, a key to walk stands you up first.
    if (seat && going) standUp();
    const boosted = Date.now() < params.boostUntil ? BOOST : 1;
    const pace = going && !seat ? (keys.has('shift') ? SPRINT : params.walking ? WALK : JOG) * boosted : 0;
    const way = heading(view.yaw, forward, strafe);
    // At once while a key is held, run out when none is; in the air there is less to push against.
    const next = move({ x: velocity.x, z: velocity.y }, { x: Math.sin(way) * pace, z: Math.cos(way) * pace }, airborne ? dt * 0.4 : dt);
    velocity.set(next.x, next.z);
    const { x, z } = player.position;
    // On a seat nothing pushes them off it: it is solid itself.
    const over = ease(7);
    // Nor off it, until they are clear of it again.
    if (leaving && Math.hypot(leaving.x - x, leaving.z - z) < 0.25) leaving = null;
    const toward = seat ?? leaving;
    const moved = toward ? { x: x + (toward.x - x) * over, z: z + (toward.z - z) * over } : (rooms.inside ? rooms : solids).move(x, z, velocity.x * dt, velocity.y * dt, RADIUS);
    const speed = dt > 0 && !toward ? Math.hypot(moved.x - x, moved.z - z) / dt : 0;
    // (What they want is kept as it is, also against a wall: taken from how far they got, it starts anew with every frame, and they shake.)
    player.position.x = moved.x;
    player.position.z = moved.z;
    const before = player.rotation.y;
    if (going && !seat) player.rotation.y += turnTo(before, way) * ease(FACING);
    if (seat) player.rotation.y += turnTo(before, seat.turn) * over;
    // Down onto it as the body folds (figure.ts), and up again.
    sat += (Number(seat !== null) - sat) * ease(6);
    const turning = dt > 0 ? turnTo(before, player.rotation.y) / dt : 0;

    const floor = rooms.inside ? rooms.floor : groundAt(moved.x, moved.z);
    // On a seat the key gets you up; there is nothing to jump from.
    if (jump && seat) standUp();
    else if (jump && !airborne && sat < 0.2) {
      airborne = true;
      rising = JUMP;
    }
    jump = false;
    if (airborne) {
      rising -= GRAVITY * dt;
      height += rising * dt;
      if (height <= floor) {
        height = floor;
        rising = 0;
        airborne = false;
      }
    } else {
      height += (floor - height) * ease(20);
    }
    player.position.y = height - sat * SEAT_DROP;
    // In the cab (extras.ts): sitting in the back as it drives; out where it stops.
    const carried = extras?.carried() ?? null;
    if (carried) {
      player.position.set(carried.x, carried.y, carried.z);
      player.rotation.y = carried.turn;
      height = carried.sitting ? carried.y + SEAT_DROP : carried.y;
      velocity.set(0, 0);
      seat = null;
      airborne = false;
    }
    // Where the camera looks; from the front, back at you.
    const ahead = turnTo(player.rotation.y, view.yaw + Math.PI);
    const look = speed > 0.5 ? 0 : Math.abs(ahead) > 1.9 ? turnTo(player.rotation.y, view.yaw) : ahead;
    const held = params.player.holding !== null ? town.things.all[params.player.holding].kind : undefined;
    hero.update(t, dt, { speed, turning, airborne, rising, look, sitting: seat !== null || !!carried?.sitting, punch: t - punchAt < PUNCH_S ? (t - punchAt) / PUNCH_S : 0, wave: t - waveAt < WAVE_S ? (t - waveAt) / WAVE_S : 0, holding: held && (HELD_UP.has(held) ? 'hand' : held === 'parcel' ? 'arms' : undefined) });

    // The camera swings in behind you as you go, unless you are looking around.
    if (speed > 1 && forward > 0 && strafe !== 0 && !dragging && t - view.lastDragged > 1.5) view.yaw -= strafe * 0.45 * dt;
    view.distance += (view.wanted - view.distance) * ease(8);
    target.set(player.position.x, height + lookAt(view.distance) - sat * SEAT_DROP, player.position.z);
    right.set(Math.cos(view.yaw), 0, -Math.sin(view.yaw));
    // Looking up, it stays off the ground and tilts up instead.
    sight.place(target, view.yaw, view.pitch, view.distance, floor + 0.45, dt, (from, to) => (rooms.inside ? rooms : solids).clearTo(from, to));
    eye.copy(sight.eye as THREE.Vector3);
    aim.copy(sight.aim as THREE.Vector3);
    hero.show(intro < INTRO_S ? 1 : shownAt(sight.away));
    if (intro < INTRO_S) {
      intro += dt;
      const k = 1 - (1 - Math.min(1, intro / INTRO_S)) ** 3;
      bent.lerpVectors(introFrom, introBend, k).lerp(aim2.lerpVectors(introBend, eye, k), k);
      eye.copy(bent);
      aim.lerpVectors(introAim, aim, k);
    }
    camera.position.copy(eye);
    if (shake > 0) {
      shake = Math.max(0, shake - dt);
      camera.position.x += (Math.random() - 0.5) * shake * 0.6;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    }
    camera.lookAt(aim);
    const fov = 55 + Math.max(0, Math.min(1, (speed - JOG) / (SPRINT - JOG))) * 7;
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * ease(4);
      camera.updateProjectionMatrix();
    }

    // She keeps up, a little behind at your side.
    if (companion) {
      const at = companion.root.position;
      const facing = player.rotation.y;
      const sx = player.position.x - Math.sin(facing) * 0.8 + Math.cos(facing) * 1.4;
      const sz = player.position.z - Math.cos(facing) * 0.8 - Math.sin(facing) * 1.4;
      const gap = Math.hypot(sx - at.x, sz - at.z);
      let sideways = 0;
      if (gap > 24) {
        besideYou();
      } else if (gap > 0.25 && dt > 0) {
        const step = Math.min(gap, Math.min(SPRINT * 1.2, gap * 2.2) * dt);
        const to = solids.move(at.x, at.z, ((sx - at.x) / gap) * step, ((sz - at.z) / gap) * step, 0.3);
        sideways = ((to.x - at.x) * right.x + (to.z - at.z) * right.z) / dt;
        at.set(to.x, groundAt(to.x, to.z), to.z);
      }
      companion.update(t, dt, camera, sideways);
    }
    near = null;
    for (const { person, cutout } of people) {
      cutout.update(t, dt, camera);
      if (Math.hypot(person.x - player.position.x, person.z - player.position.z) < TALK_DISTANCE) near = { id: person.id, name: person.name };
    }
    const extra = extras && !seat ? extras.options(player.position.x, player.position.z) : null;
    const doors = seat || carried ? [] : rooms.entrances(player.position.x, player.position.z, player.rotation.y);
    options = extra && carried ? extra.first : [...(extra?.first ?? []), ...doors, ...whatIsNear(), ...(extra?.last ?? [])];
    // The quest's beacon: a column of light where to go, breathing.
    const goal = params.target;
    beacon.visible = goal !== null;
    if (goal) {
      beacon.position.set(goal.x, groundAt(goal.x, goal.z), goal.z);
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.2 + Math.sin(t * 2.4) * 0.08;
      ring.scale.setScalar(1 + ((t * 0.8) % 1) * 0.6);
    }
    halos.forEach((halo, i) => halo.rotation.set(Math.sin(t * 0.35 + i * 2) * 0.3, 0, Math.cos(t * 0.28 + i * 2) * 0.3));
    // The people: a step of their day, drawn, heard.
    const me = params.player;
    me.x = player.position.x;
    me.z = player.position.z;
    me.facing = player.rotation.y;
    me.speed = speed;
    if (carried?.sitting) {
      // Not in the road for the town: in a cab.
      me.speed = 0;
      me.roadSince = null;
    }
    me.district = districtAt();
    // Inside, the town has you at the door.
    rooms.pin(me);
    if (me.airborne && !airborne) {
      // Landed: on a bench?
      const bench = town.things.near(me.x, me.z, 1.1, (th) => th.kind === 'bench')[0];
      if (bench) town.landedOn(me, bench);
    }
    me.airborne = airborne;
    town.step({ time: t, dt: Math.min(dt, 0.1), player: me, night: nightNow, solids });
    // Now and then, something happens around the player, from what they tend to do.
    if (t - lastDirect > DIRECT_EVERY) {
      lastDirect = t;
      const happens = direct(town, me, t, lastHappened, directing);
      if (happens) {
        town.push(happens.id, happens.goals);
        lastHappened = t;
      }
    }
    onRoad.length = 0;
    town.onRoad(onRoad);
    life.update(t, dt, player.position, companion?.root.position ?? null, onRoad, () => {
      // Hit by a car: once, not every frame of it.
      if (carried || t - lastHit < 10) return;
      lastHit = t;
      town.hitByCar(me);
    });
    // Inside, the street isn't drawn.
    if (!rooms.inside) {
      riders.update(t, camera.position);
      folk.update(t, dt, { x: player.position.x, y: height, z: player.position.z, turn: player.rotation.y, holding: me.holding, hand: hero.hand });
    }
    for (const event of town.events.splice(0)) {
      if (event.kind === 'sound') {
        params.sound?.effect(event.sound, event.x, event.z);
        continue;
      }
      if (event.kind === 'invite') {
        invited = event.id;
        continue;
      }
      if (event.kind === 'bus') {
        params.onAction({ kind: 'bus' });
        continue;
      }
      if (event.kind === 'arrested' || event.kind === 'hospital') {
        params.onAction(event.kind === 'arrested' ? { kind: 'arrested', fine: event.fine } : { kind: 'hospital', why: event.why });
        continue;
      }
      if (event.kind === 'hurt') {
        say('You’re hit!');
        shake = 0.25;
        continue;
      }
      if (event.kind === 'stole') {
        params.onAction({ kind: 'stole', amount: event.amount });
        continue;
      }
      if (event.kind !== 'said') {
        params.onTownEvent(event);
        continue;
      }
      const { said } = event;
      bubbles.add(said.id, said.phrase, said.how, t);
      const who = town.people[said.id];
      params.sound?.say(said.phrase.say, who.persona.voice, params.language, () => head(said.id), {
        delivery: said.how === 'phone' ? 'On the phone.' : said.how === 'mutter' ? 'Muttering to themselves.' : '',
        // While the voice plays, the words stay up.
        done: (played) => played && bubbles.keep(said.id, now + 1.2),
      });
    }
    bubbles.update(t, camera, stage.size, head);
    extras?.update(t, dt, camera, player, params.sound);
    rooms.update(t, dt, player, seat !== null, me.holding !== null ? town.things.all[me.holding].kind : null, nightNow);
    if (params.sound) {
      const { sound } = params;
      town.people.forEach((p, i) => {
        if (p.speed < 0.2 || (p.x - lens.x) ** 2 + (p.z - lens.z) ** 2 > 120) return;
        walked[i] += p.speed * dt;
        const stride = p.speed > 2.4 ? 1.25 : 0.72 * p.persona.look.size;
        if (walked[i] > stride) {
          walked[i] -= stride;
          sound.footstep(p.x, KERB, p.z, p.speed > 2.4 ? 0.8 : 0.45);
        }
      });
      if (!airborne && speed > 0.5 && !seat) {
        playerWalked += speed * dt;
        if (playerWalked > (speed > 2.3 ? 1.25 : 0.78)) {
          playerWalked = 0;
          sound.footstep(player.position.x, height, player.position.z, 0.5);
        }
      }
      sound.update(camera);
    }
    atmosphere.update(dt, player.position);

    frames++;
    since += dt;
    if (since >= 0.25) {
      params.onStatus({
        fps: Math.round(frames / since),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        instances: plan.buildings.length + plan.skyline.length + plan.props.length + plan.signs.length,
        tier: stage.quality.tier,
        near,
        action: options[0] ? { key: 'E', label: options[0].label } : null,
        more: options.slice(1, 5).map((o, k) => ({ key: String(k + 1), label: o.label })),
        held: me.holding !== null ? { name: (() => { const n = thingName(town.things.all[me.holding].kind, params.language); return n.meaning !== n.say ? `${n.say} (${n.meaning})` : n.say; })(), offers: [...heldOptions(town.things.all[me.holding].kind).map((o) => ({ key: o.key, label: o.label })), ...(town.nearest(me.x, me.z, 2.6) !== null ? [{ key: 'G', label: 'Give it to them' }] : [])] } : null,
        flash: flash && now < flash.until ? flash.text : null,
        health: me.health,
        district: districtAt(),
        place: rooms.title ?? plan.districts.find((d) => Math.hypot(d.x - player.position.x, d.z - player.position.z) < 34)?.name ?? null,
        loading: false,
        x: me.x,
        z: me.z,
        looking: view.yaw + Math.PI,
      });
      frames = 0;
      since = 0;
    }
    renderer.info.reset();
  });

  // Development: the lab can stand you somewhere and look somewhere, to check the city without walking it.
  if (import.meta.env.DEV) {
    (window as { __city?: unknown }).__city = { plan, people: initial.people, player, view, life, town, extras: initial.extras, rooms, skipIntro: () => (intro = INTRO_S) };
  }

  return {
    update(next) {
      if (next.hour !== params.hour) atmosphere.set(next.hour);
      if (next.travel && next.travel !== params.travel) {
        // Off somewhere: out of any room and up from any bench first.
        rooms.leave();
        teleport(next.travel.x, groundAt(next.travel.x, next.travel.z), next.travel.z, Math.PI);
        besideYou();
      }
      params = next;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onMenu);
      bubbles.dispose();
      extras?.dispose();
      atmosphere.dispose();
    },
  };
};
