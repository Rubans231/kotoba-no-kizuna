import * as THREE from 'three';
import type { Phrase } from '../../../lib/world/city/encounters';
import { cabRoute, newRide, rideOver, routeAt, stepRide } from '../../../lib/world/city/cab';
import type { Kerb, Ride } from '../../../lib/world/city/cab';
import { carAt } from '../../../lib/world/city/traffic';
import type { Car } from '../../../lib/world/city/traffic';
import { groundAt } from '../../../lib/world/city/walk';
import type { CitySolids } from '../../../lib/world/city/walk';
import type { Stage } from '../../scene3d/engine/stage';
import { companionInWorld } from '../cast/companion';
import type { CompanionInWorld } from '../cast/companion';
import { Cutout } from './cutout';
import { Figures } from './figures';
import { Many, placed } from './pieces';
import { SEATS, lookOf } from './riders';
import type { Materials, Pieces } from './pieces';
import type { CitySound } from './sound';

/**
 * What the map and the phone add to the city's scene: the nameplates of the
 * famous buildings when you are near (a few at a time, in HTML over the
 * canvas, like a sign: the name in the language and its reading), the cab
 * that comes to the kerb and drives you (sitting in the back) through the
 * streets to where you asked, a companion out with you, and what E can do at a
 * station, at the cab, at a café with a friend. The game (CityView, Phone,
 * Play) writes what should be into a SceneExtras; the scene draws it.
 */

export interface Plate {
  name: Phrase;
  x: number;
  z: number;
  /** How high the plate hangs. */
  y: number;
}

export interface Taxi {
  from: { x: number; z: number };
  to: { x: number; z: number; turn: number };
  /** Set by the scene: when it set off (its clock), and whether it is at the kerb. */
  start: number | null;
  waiting: boolean;
}

/** In the cab: from the kerb where it waited to the kerb by `door`. */
export interface CabRide {
  from: Kerb;
  to: Kerb;
  /** Where you get out: the door of the place asked for. */
  door: { x: number; z: number };
  /** Set by the game to skip to the end (a fade); by the scene, once you are there. */
  skip?: boolean;
  onArrive?: () => void;
}

export interface Guest {
  id: string;
  name: string;
  /** Whose model, or picture. */
  characterId: string;
  sprite: string | null;
}

/** Something E (or a number) can do here, told to the game as `{ kind: 'extra', id }`. */
export interface ExtraSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  /** How near, m. */
  within: number;
}

export interface SceneExtras {
  plates: Plate[];
  /** Always there: the stations. */
  spots: ExtraSpot[];
  /** For now: a café to go into together, and so on. */
  more: ExtraSpot[];
  taxi: Taxi | null;
  /** Riding in the cab. */
  ride: CabRide | null;
  guest: Guest | null;
  /** Where the guest is, for the game (a café together). */
  guestAt: { x: number; z: number } | null;
}

export function newExtras(): SceneExtras {
  return { plates: [], spots: [], more: [], taxi: null, ride: null, guest: null, guestAt: null };
}

export interface ExtraOption {
  verb: 'extra';
  id: string;
  label: string;
}

/** Nameplates: up to this many, this near. */
const PLATES = 3;
const PLATE_NEAR = 70;
const TAXI_YELLOW = '#f2c21b';
const TAXI_S = 7;
/** Routes longer than this go faster; longer still, the middle is skipped in a fade, m. */
const RIDE_FAST = 260;
const RIDE_LONG = 620;
/** Where you sit in the cab: in the back, on the right; the cabbie at the wheel. */
const BACK_SEAT = { x: -0.38, y: 0.5, z: -0.8 };
const FADE_S = 0.7;

/** Where the player is while riding, for the scene: sitting in the cab, or (the last time) standing where they got out. */
export interface Carried {
  x: number;
  y: number;
  z: number;
  turn: number;
  sitting: boolean;
}
export function addExtras(stage: Stage, pieces: Pieces, materials: Materials, extras: SceneExtras, solids: CitySolids, language: string, accent: string, traffic: readonly Car[] = []) {
  const { scene } = stage;
  const matrix = new THREE.Matrix4();

  // --- The nameplates. ---
  const layer = document.createElement('div');
  layer.className = 'city-plates';
  (stage.renderer.domElement.parentElement ?? document.body).appendChild(layer);
  const els = Array.from({ length: PLATES }, () => {
    const el = document.createElement('div');
    el.className = 'city-plate';
    const say = document.createElement('div');
    say.className = 'city-plate__say';
    say.lang = language || 'en';
    const reading = document.createElement('div');
    reading.className = 'city-plate__reading';
    const meaning = document.createElement('div');
    meaning.className = 'city-plate__meaning';
    el.append(say, reading, meaning);
    el.style.display = 'none';
    layer.appendChild(el);
    return { el, say, reading, meaning, shown: null as Plate | null };
  });
  const at = new THREE.Vector3();

  // --- The cab: a car of the kit, yellow, with a lit sign on its roof. ---
  const cab = new Many(scene, pieces, materials, 'car_sedan', 1, { moving: true });
  cab.colour(0, new THREE.Color(TAXI_YELLOW));
  const hide = () => {
    cab.set(0, placed(matrix, 0, -50, 0, 0, 0.001));
    cab.done();
  };
  hide();
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffd84a';
    ctx.fillRect(0, 0, 128, 48);
    ctx.fillStyle = '#1b1b1b';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI', 64, 26);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.22), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  sign.visible = false;
  scene.add(sign);
  // The cabbie, at the wheel.
  const cabbie = new Figures(scene, pieces, materials, 1, { legs: false });
  const cabbieLook = lookOf(4242, 'office');
  cabbie.paint(0, cabbieLook);
  const cabMatrix = new THREE.Matrix4();
  /** Draws the cab (and its driver) there. */
  const drawCab = (x: number, z: number, turn: number) => {
    placed(cabMatrix, x, 0, z, turn);
    cab.set(0, cabMatrix);
    cab.done();
    const { driver } = SEATS.car_sedan;
    cabbie.place(0, cabMatrix, driver.x, driver.y, driver.z, 0, { ...cabbieLook, size: cabbieLook.size * SEATS.car_sedan.size }, { sitting: true, left: -1.15, right: -1.15 });
    cabbie.done();
    cabbie.show(true);
    sign.visible = true;
    sign.position.set(x - Math.sin(turn) * 0.3, 1.72, z - Math.cos(turn) * 0.3);
    sign.rotation.y = turn + Math.PI / 2;
  };
  const hideCabbie = () => cabbie.show(false);
  hideCabbie();

  // --- The ride: the cab on its route, you in the back. ---
  let riding: { of: CabRide; ride: Ride; rate: number; fadeAt: number | null; jumpTo: number | null; faded: boolean; skipped: boolean; out: Carried | null } | null = null;
  const fade = document.createElement('div');
  fade.style.cssText = 'position:absolute;inset:0;background:#05070c;opacity:0;pointer-events:none;transition:opacity 0.6s ease;z-index:4';
  layer.appendChild(fade);
  const others: { x: number; z: number; length: number }[] = [];
  /** Where you sit in the cab where it is now: the seat, turned with it. */
  const backSeat = (ride: Ride): Carried => {
    const at = routeAt(ride.route, ride.s);
    const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
    return { x: at.x + BACK_SEAT.x * c + BACK_SEAT.z * s, y: BACK_SEAT.y + 0.08 - 0.91, z: at.z - BACK_SEAT.x * s + BACK_SEAT.z * c, turn: at.turn, sitting: true };
  };

  // --- A companion out with you. ---
  let guest: { of: Guest; cutout: CompanionInWorld } | null = null;
  const you = new THREE.Vector3();

  let honked = false;
  return {
    /** What can be done here: first (before the rest), and last (on a number key). */
    options(x: number, z: number): { first: ExtraOption[]; last: ExtraOption[] } {
      const first: ExtraOption[] = [];
      const last: ExtraOption[] = [];
      if (riding) return { first: [{ verb: 'extra', id: 'ride-skip', label: 'Skip to the end of the ride' }], last };
      const { taxi } = extras;
      if (taxi?.waiting && Math.hypot(taxi.to.x - x, taxi.to.z - z) < 5) first.push({ verb: 'extra', id: 'taxi', label: 'Get in the taxi' });
      for (const spot of [...extras.more, ...extras.spots]) {
        if (Math.hypot(spot.x - x, spot.z - z) < spot.within) first.push({ verb: 'extra', id: spot.id, label: spot.label });
      }
      if (guest && extras.guestAt && Math.hypot(extras.guestAt.x - x, extras.guestAt.z - z) < 3.5) last.push({ verb: 'extra', id: 'guest-bye', label: `Say goodbye to ${guest.of.name}` });
      return { first, last };
    },

    /** In the cab: where the player sits now; the frame they get out, where they stand. Null otherwise. */
    carried(): Carried | null {
      if (!riding) return null;
      if (riding.out) {
        const out = riding.out;
        riding = null;
        return out;
      }
      return backSeat(riding.ride);
    },

    update(t: number, dt: number, camera: THREE.PerspectiveCamera, player: THREE.Object3D, sound: CitySound | null): void {
      const { x: px, z: pz } = player.position;
      // Nameplates: the nearest few in front.
      const near = extras.plates
        .map((plate) => ({ plate, d: Math.hypot(plate.x - px, plate.z - pz) }))
        .filter((p) => p.d < PLATE_NEAR)
        .sort((a, b) => a.d - b.d)
        .slice(0, PLATES);
      els.forEach((slot, k) => {
        const item = near[k];
        if (!item) {
          slot.el.style.display = 'none';
          slot.shown = null;
          return;
        }
        const { plate, d } = item;
        at.set(plate.x, plate.y, plate.z).project(camera);
        if (at.z > 1 || Math.abs(at.x) > 1.2 || Math.abs(at.y) > 1.2) {
          slot.el.style.display = 'none';
          return;
        }
        if (slot.shown !== plate) {
          slot.shown = plate;
          slot.say.textContent = plate.name.say;
          slot.reading.textContent = plate.name.reading && plate.name.reading !== plate.name.say ? plate.name.reading : '';
          slot.meaning.textContent = plate.name.meaning !== plate.name.say ? plate.name.meaning : '';
        }
        slot.el.style.display = '';
        const sx = (at.x * 0.5 + 0.5) * stage.size.width;
        const sy = (-at.y * 0.5 + 0.5) * stage.size.height;
        slot.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${Math.max(0.75, Math.min(1, 30 / d)).toFixed(3)})`;
        slot.el.style.opacity = Math.min(1, (PLATE_NEAR - d) / 15).toFixed(2);
      });

      // The ride: along the streets, at red and behind the car ahead; a long one faster, or faded through.
      if (extras.ride && riding?.of !== extras.ride) {
        const route = cabRoute(extras.ride.from, extras.ride.to);
        riding = { of: extras.ride, ride: newRide(route), rate: route.length > RIDE_FAST ? 1.7 : 1, fadeAt: null, jumpTo: null, faded: false, skipped: false, out: null };
      }
      if (riding && !riding.out) {
        const r = riding;
        const { route } = r.ride;
        if (r.fadeAt === null && r.of.skip && !r.skipped) {
          r.skipped = true;
          r.fadeAt = t;
          r.jumpTo = route.length;
        } else if (r.fadeAt === null && route.length > RIDE_LONG && !r.faded && r.ride.s > 150) {
          r.faded = true;
          r.fadeAt = t;
          r.jumpTo = Math.max(r.ride.s, route.length - 180);
        }
        if (r.fadeAt !== null) {
          fade.style.opacity = '1';
          if (t - r.fadeAt > FADE_S && r.jumpTo !== null) {
            // Through the dark: on to near the end (or the end, skipped).
            r.ride.s = r.jumpTo;
            r.ride.speed = 0;
            r.jumpTo = null;
          }
          if (t - r.fadeAt > FADE_S * 2) {
            r.fadeAt = null;
            fade.style.opacity = '0';
          }
        } else {
          others.length = 0;
          const here = routeAt(route, r.ride.s);
          for (const car of traffic) {
            const c = carAt(car);
            if (Math.abs(c.x - here.x) < 40 && Math.abs(c.z - here.z) < 40) others.push({ x: c.x, z: c.z, length: car.length });
          }
          stepRide(r.ride, t, Math.min(dt, 0.1) * r.rate, others);
        }
        const at = routeAt(route, r.ride.s);
        drawCab(at.x, at.z, at.turn);
        // In your seat as it is drawn (the scene placed you a step before the cab moved).
        const seat = backSeat(r.ride);
        player.position.set(seat.x, seat.y, seat.z);
        player.rotation.y = seat.turn;
        if (rideOver(r.ride) && r.fadeAt === null) {
          // Out, on the pavement beside the cab, facing the door.
          const side = Math.atan2(r.of.door.x - at.x, r.of.door.z - at.z);
          const ox = at.x + Math.sin(side) * 2.6;
          const oz = at.z + Math.cos(side) * 2.6;
          r.out = { x: ox, y: groundAt(ox, oz), z: oz, turn: side, sitting: false };
          sound?.effect('honk', at.x, at.z);
          extras.ride = null;
          fade.style.opacity = '0';
          r.of.onArrive?.();
        }
      }

      // The cab.
      const { taxi } = extras;
      if (riding) {
        // Drawn above.
      } else if (taxi) {
        if (taxi.start === null) {
          taxi.start = t;
          honked = false;
        }
        const k = Math.min(1, (t - taxi.start) / TAXI_S);
        const ease = 1 - (1 - k) ** 2;
        const x = taxi.from.x + (taxi.to.x - taxi.from.x) * ease;
        const z = taxi.from.z + (taxi.to.z - taxi.from.z) * ease;
        if (k >= 1 && !taxi.waiting) {
          taxi.waiting = true;
          if (!honked) sound?.effect('honk', x, z);
          honked = true;
        }
        drawCab(x, z, taxi.to.turn);
      } else if (sign.visible) {
        sign.visible = false;
        hide();
        hideCabbie();
      }

      // A companion with you: beside you, a little behind; brought along when you travel.
      if (extras.guest?.id !== guest?.of.id) {
        guest?.cutout.remove();
        guest = null;
        if (extras.guest) {
          // No picture of her: her ring of light still walks with you.
          const cutout = companionInWorld(stage, { ...extras.guest, sprite: extras.guest.sprite ?? '' }, accent, (sprite) => new Cutout(stage, sprite, accent), () => you);
          guest = cutout && { of: extras.guest, cutout };
          cutout?.root.position.set(px - 2, groundAt(px - 2, pz + 1), pz + 1);
        }
      }
      if (guest) guest.cutout.root.visible = !riding;
      you.copy(player.position);
      if (guest && !riding) {
        const g = guest.cutout.root.position;
        const facing = player.rotation.y;
        const sx = px - Math.sin(facing) * 0.8 + Math.cos(facing) * 1.4;
        const sz = pz - Math.cos(facing) * 0.8 - Math.sin(facing) * 1.4;
        const gap = Math.hypot(sx - g.x, sz - g.z);
        let sideways = 0;
        if (gap > 24) g.set(sx, groundAt(sx, sz), sz);
        else if (gap > 0.25 && dt > 0) {
          const step = Math.min(gap, Math.min(9, gap * 2.2) * dt);
          const to = solids.move(g.x, g.z, ((sx - g.x) / gap) * step, ((sz - g.z) / gap) * step, 0.3);
          const right = { x: Math.cos(camera.rotation.y), z: -Math.sin(camera.rotation.y) };
          sideways = ((to.x - g.x) * right.x + (to.z - g.z) * right.z) / dt;
          g.set(to.x, groundAt(to.x, to.z), to.z);
        }
        guest.cutout.update(t, dt, camera, sideways);
        extras.guestAt = { x: g.x, z: g.z };
      } else extras.guestAt = null;
    },

    dispose(): void {
      layer.remove();
      fade.remove();
      texture.dispose();
    },
  };
}
