import * as THREE from 'three';
import type { Phrase } from '../../../lib/world/city/encounters';
import { groundAt } from '../../../lib/world/city/walk';
import type { CitySolids } from '../../../lib/world/city/walk';
import type { Stage } from '../../scene3d/engine/stage';
import { Cutout } from './cutout';
import { Many, placed } from './pieces';
import type { Materials, Pieces } from './pieces';
import type { CitySound } from './sound';

/**
 * What the map and the phone add to the city's scene: the nameplates of the
 * famous buildings when you are near (a few at a time, in HTML over the
 * canvas, like a sign: the name in the language and its reading), the cab
 * that comes to the kerb, a companion out with you, and what E can do at a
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

export interface Guest {
  id: string;
  name: string;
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
  guest: Guest | null;
  /** Where the guest is, for the game (a café together). */
  guestAt: { x: number; z: number } | null;
}

export function newExtras(): SceneExtras {
  return { plates: [], spots: [], more: [], taxi: null, guest: null, guestAt: null };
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

export function addExtras(stage: Stage, pieces: Pieces, materials: Materials, extras: SceneExtras, solids: CitySolids, language: string, accent: string) {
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

  // --- A companion out with you. ---
  let guest: { of: Guest; cutout: Cutout } | null = null;

  let honked = false;
  return {
    /** What can be done here: first (before the rest), and last (on a number key). */
    options(x: number, z: number): { first: ExtraOption[]; last: ExtraOption[] } {
      const first: ExtraOption[] = [];
      const last: ExtraOption[] = [];
      const { taxi } = extras;
      if (taxi?.waiting && Math.hypot(taxi.to.x - x, taxi.to.z - z) < 5) first.push({ verb: 'extra', id: 'taxi', label: 'Get in the taxi' });
      for (const spot of [...extras.more, ...extras.spots]) {
        if (Math.hypot(spot.x - x, spot.z - z) < spot.within) first.push({ verb: 'extra', id: spot.id, label: spot.label });
      }
      if (guest && extras.guestAt && Math.hypot(extras.guestAt.x - x, extras.guestAt.z - z) < 3.5) last.push({ verb: 'extra', id: 'guest-bye', label: `Say goodbye to ${guest.of.name}` });
      return { first, last };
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

      // The cab.
      const { taxi } = extras;
      if (taxi) {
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
        cab.set(0, placed(matrix, x, 0, z, taxi.to.turn));
        cab.done();
        sign.visible = true;
        sign.position.set(x, 1.72, z);
        sign.rotation.y = taxi.to.turn + Math.PI / 2;
      } else if (sign.visible) {
        sign.visible = false;
        hide();
      }

      // A companion with you: beside you, a little behind; brought along when you travel.
      if (extras.guest?.id !== guest?.of.id) {
        if (guest) scene.remove(guest.cutout.root);
        guest = null;
        if (extras.guest) {
          // No picture of her: her ring of light still walks with you.
          guest = { of: extras.guest, cutout: new Cutout(stage, extras.guest.sprite ?? '', accent) };
          scene.add(guest.cutout.root);
          guest.cutout.root.position.set(px - 2, groundAt(px - 2, pz + 1), pz + 1);
        }
      }
      if (guest) {
        const g = guest.cutout.root.position;
        const facing = player.rotation.y;
        const sx = px - Math.sin(facing) * 0.8 + Math.cos(facing) * 1.4;
        const sz = pz - Math.cos(facing) * 0.8 - Math.sin(facing) * 1.4;
        const gap = Math.hypot(sx - g.x, sz - g.z);
        let sideways = 0;
        if (gap > 24) g.set(sx, groundAt(sx, sz), sz);
        else if (gap > 0.25 && dt > 0) {
          const step = Math.min(gap, Math.min(12, gap * 3.2) * dt);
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
      texture.dispose();
    },
  };
}
