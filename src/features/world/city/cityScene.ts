import * as THREE from 'three';
import { STYLES, signWords } from '../../../lib/world/city/styles';
import { KERB } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { CitySolids, groundAt, heading } from '../../../lib/world/city/walk';
import type { SceneFactory } from '../../scene3d/Scene3D';
import type { WorldPerson, WorldStatus } from '../worldScene';
import { makeAtmosphere } from './atmosphere';
import type { Hour } from './atmosphere';
import { loadCharacter } from './character';
import { Cutout } from './cutout';
import { addBridges, addBuildings } from './facade';
import { addLife } from './life';
import { addTownsfolk } from './people';
import { Bubbles } from './bubbles';
import type { CitySound } from './sound';
import { line } from '../../../lib/world/city/people/lines';
import { describe } from '../../../lib/world/city/people/persona';
import type { PlayerState, Town, TownEvent } from '../../../lib/world/city/people/town';
import { Many, loadPieces, makeMaterials, placed } from './pieces';
import type { Shared } from './pieces';
import { addSigns } from './signs';
import { addStreets } from './streets';

/**
 * The demo city, put together: what src/lib/world/city/ planned, drawn and
 * alive, the main character in third person, and the companions. Leaving
 * the page frees all of it on the graphics card, for the language model.
 */

/** What the player can do where they stand, with E. */
export type CityAction =
  | { kind: 'talk'; id: string; name: string }
  /** Someone of the town, by their number: they stop, turned to the player, until let go. */
  | { kind: 'person'; id: number }
  /** Someone's dropped shopping. */
  | { kind: 'pickup'; id: number; index: number }
  /** Their suitcase, into their car. */
  | { kind: 'deliver'; id: number }
  | { kind: 'buy' }
  | { kind: 'read'; text: string }
  | { kind: 'sit' }
  | { kind: 'stand' };

export interface CityStatus extends WorldStatus {
  x: number;
  z: number;
  /** What E would do now, and its words for the prompt. */
  action: (CityAction & { label: string }) | null;
  /** The district the player is in, by its place in plan.districts. */
  district: number | null;
  /** The way the camera looks, for the map: radians, 0 is south (+z). */
  looking: number;
}

export interface CitySceneParams {
  plan: CityPlan;
  language: string;
  topics: string[];
  companion: { name: string; sprite: string | null } | null;
  people: WorldPerson[];
  hour: Hour;
  /** Go there; a new object each time. */
  travel: { x: number; z: number } | null;
  /** Where the quest beacon stands, if anywhere. */
  target: { x: number; z: number } | null;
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
  onKey: (key: 'map' | 'hour') => void;
}

const WALK = 4;
const RUN = 9.5;
const JUMP = 6.2;
const GRAVITY = 17;
const RADIUS = 0.35;
const TALK_DISTANCE = 3.4;
/** How near the rest has to be to use it, m. */
const ASK_DISTANCE = 2.4;
const USE_DISTANCE = 2.2;
const SIT_DISTANCE = 1.6;
/** Shop signs are read from the street, facing them, at most this far. */
const READ_DISTANCE = 8;
/** Sitting, the body comes down this far onto the seat. */
const SEAT_DROP = 0.42;
const BOOST = 1.4;
const INTRO_S = 4;
const KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' ', 'e', 'm', 't']);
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

  const [pieces, hero] = await Promise.all([loadPieces(stage), loadCharacter(stage, style.accents[0])]);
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
  scene.add(player);
  const companion = initial.companion?.sprite ? new Cutout(stage, initial.companion.sprite, style.accents[1]) : null;
  const besideYou = () => companion?.root.position.set(player.position.x - 1.4, groundAt(player.position.x, player.position.z), player.position.z + 0.8);
  if (companion) {
    scene.add(companion.root);
    besideYou();
  }
  // --- What can be used: machines, benches, signs; and the quest's beacon. ---
  const words = signWords(plan.style, initial.language);
  const machines = plan.props.filter((p) => p.piece === 'vending');
  const benches = plan.props.filter((p) => p.piece === 'bench');
  const readable = plan.signs.filter((sign) => sign.y < 9);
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
  let seat: (typeof benches)[number] | null = null;
  let offer: (CityAction & { label: string }) | null = null;
  /** Does what E offers. */
  const perform = (action: CityAction & { label: string }) => {
    if (action.kind === 'sit') {
      seat = benches.reduce((a, b) => (Math.hypot(a.x - player.position.x, a.z - player.position.z) < Math.hypot(b.x - player.position.x, b.z - player.position.z) ? a : b));
      // A bench's seat faces away from its `turn` (its back is that way): sit facing out.
      const out = seat.turn + Math.PI;
      player.position.set(seat.x + Math.sin(out) * 0.12, player.position.y, seat.z + Math.cos(out) * 0.12);
      player.rotation.y = out;
      velocity.set(0, 0);
    } else if (action.kind === 'stand') standUp();
    else if (action.kind === 'person') town.hold(action.id, 600);
    params.onAction(action);
  };
  const standUp = () => {
    if (!seat) return;
    player.position.set(seat.x - Math.sin(seat.turn) * 0.9, player.position.y, seat.z - Math.cos(seat.turn) * 0.9);
    seat = null;
  };
  /** What E would do here, the nearest of its kind first: a companion, a passer-by, a machine, a bench, a sign. */
  const whatIsNear = (): (CityAction & { label: string }) | null => {
    if (seat) return { kind: 'stand', label: 'Stand up' };
    const { x, z } = player.position;
    const facing = player.rotation.y;
    const ahead = (px: number, pz: number) => ((px - x) * Math.sin(facing) + (pz - z) * Math.cos(facing)) / Math.max(0.01, Math.hypot(px - x, pz - z));
    if (near) return { kind: 'talk', id: near.id, name: near.name, label: `Talk to ${near.name}` };
    const mine = params.player;
    const car = town.carNear(mine);
    if (car !== null) return { kind: 'deliver', id: car, label: 'Put the suitcase in the car' };
    const item = town.itemNear(x, z);
    if (item) {
      const thing = line(params.language, 'items', item.item);
      return { kind: 'pickup', id: item.id, index: item.index, label: `Pick up the ${thing.say}${thing.meaning !== thing.say ? ` (${thing.meaning})` : ''}` };
    }
    const someone = town.nearest(x, z, ASK_DISTANCE);
    if (someone !== null) {
      const person = town.people[someone];
      const s = person.situation;
      const hint = s?.kind === 'luggage' && s.help !== 'carrying' ? ' · struggling with a suitcase' : s?.kind === 'spill' ? ' · dropped their shopping' : s?.kind === 'lost' && person.activity === 'lost' ? ' · looks lost' : person.following === 'player' ? ' · walking with you' : '';
      return { kind: 'person', id: someone, label: `Talk to ${params.nameOf(someone) ?? describe(person.persona)}${hint}` };
    }
    if (machines.some((m) => Math.hypot(m.x - x, m.z - z) < USE_DISTANCE)) return { kind: 'buy', label: 'Buy a drink' };
    if (benches.some((b) => Math.hypot(b.x - x, b.z - z) < SIT_DISTANCE)) return { kind: 'sit', label: 'Sit down' };
    let sign: (typeof readable)[number] | null = null;
    let best = READ_DISTANCE;
    for (const candidate of readable) {
      const d = Math.hypot(candidate.x - x, candidate.z - z);
      if (d < best && ahead(candidate.x, candidate.z) > 0.3) [sign, best] = [candidate, d];
    }
    if (sign) {
      // As signs.ts draws it.
      const from = sign.topic && initial.topics.length ? initial.topics : words;
      const text = from[sign.word % from.length];
      if (text) return { kind: 'read', text, label: `Read “${text}”` };
    }
    return null;
  };

  const people = initial.people.flatMap((person) => {
    if (!person.sprite) return [];
    const cutout = new Cutout(stage, person.sprite, style.accents[0]);
    cutout.root.position.set(person.x, groundAt(person.x, person.z), person.z);
    scene.add(cutout.root);
    return [{ person, cutout }];
  });

  // --- Keys and mouse. ---
  const keys = new Set<string>();
  const view = { yaw: 0, pitch: -0.1, distance: 5.6, wanted: 5.6, lastDragged: -10 };
  let near: { id: string; name: string } | null = null;
  let jump = false;
  let intro = 0;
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
    else if (key === 'e' && offer) perform(offer);
    else if (key === 'm') params.onKey('map');
    else if (key === 't') params.onKey('hour');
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
    view.wanted = THREE.MathUtils.clamp(view.wanted * (1 + Math.sign(event.deltaY) * 0.12), 2, 18);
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
  const back = new THREE.Vector3();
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
  let rising = 0;
  let airborne = false;
  let frames = 0;
  let since = 0;
  const onRoad: { x: number; z: number }[] = [];
  /** How far each has walked since their last footstep, and the player. */
  const walked = new Float32Array(town.people.length);
  let playerWalked = 0;
  const lens = camera.position;
  const head = (id: number) => {
    const p = town.people[id];
    if (!p || p.activity === 'inside' || p.activity === 'gone') return null;
    return { x: p.x, y: KERB + p.persona.look.size * 1.72 - (p.activity === 'sit' ? 0.42 : p.activity === 'crouch' ? 0.4 : 0), z: p.z };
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
    const pace = going && !seat ? (keys.has('shift') ? RUN : WALK) * boosted : 0;
    const way = heading(view.yaw, forward, strafe);
    const blend = ease(airborne ? 2 : going ? 9 : 12);
    velocity.x += (Math.sin(way) * pace - velocity.x) * blend;
    velocity.y += (Math.cos(way) * pace - velocity.y) * blend;
    if (!going && velocity.length() < 0.05) velocity.set(0, 0);
    const { x, z } = player.position;
    const moved = solids.move(x, z, velocity.x * dt, velocity.y * dt, RADIUS);
    const speed = dt > 0 ? Math.hypot(moved.x - x, moved.z - z) / dt : 0;
    player.position.x = moved.x;
    player.position.z = moved.z;
    const before = player.rotation.y;
    if (going) player.rotation.y += turnTo(before, way) * ease(11);
    const turning = dt > 0 ? turnTo(before, player.rotation.y) / dt : 0;

    const floor = groundAt(moved.x, moved.z);
    if (jump && !airborne) {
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
    player.position.y = height - (seat ? SEAT_DROP : 0);
    // Where the camera looks; from the front, back at you.
    const ahead = turnTo(player.rotation.y, view.yaw + Math.PI);
    const look = speed > 0.5 ? 0 : Math.abs(ahead) > 1.9 ? turnTo(player.rotation.y, view.yaw) : ahead;
    hero.update(t, dt, { speed, turning, airborne, rising, look, sitting: seat !== null });

    // The camera swings in behind you as you go, unless you are looking around.
    if (speed > 1 && forward > 0 && strafe !== 0 && !dragging && t - view.lastDragged > 1.5) view.yaw -= strafe * 0.45 * dt;
    view.distance += (view.wanted - view.distance) * ease(8);
    target.set(player.position.x, height + 1.5, player.position.z);
    back.set(Math.sin(view.yaw) * Math.cos(view.pitch), Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch));
    right.set(Math.cos(view.yaw), 0, -Math.sin(view.yaw));
    eye.copy(target).addScaledVector(back, view.distance).addScaledVector(right, 0.45);
    // Looking up, it stays off the ground and tilts up instead.
    aim.copy(target).addScaledVector(back, -6);
    if (eye.y < floor + 0.45) eye.y = floor + 0.45;
    eye.lerpVectors(target, eye, solids.clearTo(target, eye));
    if (intro < INTRO_S) {
      intro += dt;
      const k = 1 - (1 - Math.min(1, intro / INTRO_S)) ** 3;
      bent.lerpVectors(introFrom, introBend, k).lerp(aim2.lerpVectors(introBend, eye, k), k);
      eye.copy(bent);
      aim.lerpVectors(introAim, aim, k);
    }
    camera.position.copy(eye);
    camera.lookAt(aim);
    const fov = 55 + Math.max(0, Math.min(1, (speed - WALK) / (RUN - WALK))) * 8;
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
        const step = Math.min(gap, Math.min(RUN * 1.3, gap * 3.2) * dt);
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
    offer = whatIsNear();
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
    const mine = params.player;
    mine.x = player.position.x;
    mine.z = player.position.z;
    mine.facing = player.rotation.y;
    town.step({ time: t, dt: Math.min(dt, 0.1), player: mine, night: nightNow, solids });
    onRoad.length = 0;
    town.onRoad(onRoad);
    life.update(t, dt, player.position, companion?.root.position ?? null, onRoad);
    folk.update(t, dt, { x: player.position.x, y: height, z: player.position.z, turn: player.rotation.y, carrying: mine.carrying !== null });
    for (const event of town.events.splice(0)) {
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
        if (playerWalked > (speed > WALK + 1 ? 1.3 : 0.75)) {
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
        action: offer,
        district: districtAt(),
        place: plan.districts.find((d) => Math.hypot(d.x - player.position.x, d.z - player.position.z) < 34)?.name ?? null,
        loading: false,
        x: player.position.x,
        z: player.position.z,
        looking: view.yaw + Math.PI,
      });
      frames = 0;
      since = 0;
    }
    renderer.info.reset();
  });

  // Development: the lab can stand you somewhere and look somewhere, to check the city without walking it.
  if (import.meta.env.DEV) {
    (window as { __city?: unknown }).__city = { plan, people: initial.people, player, view, life, town, skipIntro: () => (intro = INTRO_S) };
  }

  return {
    update(next) {
      if (next.hour !== params.hour) atmosphere.set(next.hour);
      if (next.travel && next.travel !== params.travel) {
        player.position.set(next.travel.x, groundAt(next.travel.x, next.travel.z), next.travel.z);
        height = player.position.y;
        airborne = false;
        velocity.set(0, 0);
        view.yaw = 0;
        player.rotation.y = Math.PI;
        intro = INTRO_S;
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
      atmosphere.dispose();
    },
  };
};
