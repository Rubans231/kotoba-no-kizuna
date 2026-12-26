import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { random } from '../../../lib/world/random';
import { makePersona } from '../../../lib/world/city/people/persona';
import type { Kind } from '../../../lib/world/city/people/persona';
import type { Thing } from '../../../lib/world/city/people/things';
import type { Town } from '../../../lib/world/city/people/town';
import { carAt, drivingOff } from '../../../lib/world/city/traffic';
import type { Car, CarKind } from '../../../lib/world/city/traffic';
import { Figures } from './figures';
import type { FigureLook } from './figures';
import { placed } from './pieces';
import type { Materials, Pieces } from './pieces';

/**
 * Who is in the cars: every car of the traffic has its driver, seen through
 * the glass (sitting, hands on the wheel), and the buses a few passengers;
 * someone of the town who drives off in their parked car is at its wheel as
 * it goes. Cheap: one figure each, a draw per part, moved with the car's own
 * matrix, and only near the camera.
 */

/** Where one sits in each, in the car's own coordinates (it faces +z; the driver on the left, +x): the seat's height. */
export const SEATS: Record<CarKind, { driver: { x: number; y: number; z: number }; size: number; passengers: { x: number; z: number }[] }> = {
  car_sedan: { driver: { x: 0.38, y: 0.5, z: -0.15 }, size: 0.96, passengers: [{ x: -0.38, z: -0.15 }, { x: -0.38, z: -0.9 }, { x: 0.38, z: -0.9 }] },
  car_sport: { driver: { x: 0.36, y: 0.36, z: -0.35 }, size: 0.9, passengers: [{ x: -0.36, z: -0.35 }] },
  car_van: { driver: { x: 0.45, y: 0.95, z: 1.05 }, size: 0.98, passengers: [{ x: -0.45, z: 1.05 }] },
  car_bus: {
    driver: { x: 0.72, y: 1.25, z: 3.85 },
    size: 1,
    passengers: [2.4, 0.8, -0.8, -2.4, -4.0].flatMap((z) => [{ x: -0.72, z }, { x: 0.72, z }]),
  },
};

/** How near the camera a car's people are drawn, m. */
const NEAR = 140;
const KINDS: Kind[] = ['office', 'office', 'courier', 'parent', 'shopper', 'elder', 'student', 'traveller', 'friend'];

/** A look for someone who isn't one of the town's: from a seed. */
export function lookOf(seed: number, kind?: Kind): FigureLook {
  return makePersona(seed, 0, 'en', kind).look;
}

interface Seat {
  car: Car;
  x: number;
  y: number;
  z: number;
  driver: boolean;
  look: FigureLook;
}

export interface Riders {
  update(t: number, camera: THREE.Vector3): void;
}

export function addRiders(stage: Stage, pieces: Pieces, materials: Materials, cars: readonly Car[], town: Town, seed: number): Riders {
  const next = random(seed ^ 0x61d3e5);
  const seats: Seat[] = [];
  for (const car of cars) {
    const seat = SEATS[car.kind];
    seats.push({ car, ...seat.driver, driver: true, look: lookOf(next() * 1e6 + 1, KINDS[Math.floor(next() * KINDS.length)]) });
    // A bus has a few aboard; now and then a car has a passenger too.
    const aboard = car.kind === 'car_bus' ? 2 + Math.floor(next() * 6) : next() < 0.2 ? 1 : 0;
    const free = [...seat.passengers];
    for (let k = 0; k < aboard && free.length; k++) {
      const [at] = free.splice(Math.floor(next() * free.length), 1);
      seats.push({ car, x: at.x, y: seat.driver.y, z: at.z, driver: false, look: lookOf(next() * 1e6 + 1, KINDS[Math.floor(next() * KINDS.length)]) });
    }
  }
  // The town's parked cars: whoever drives one off.
  const parked = town.things.all.filter((t) => t.kind === 'car') as (Thing & { leaving?: number })[];
  const figures = new Figures(stage.scene, pieces, materials, seats.length + parked.length, { legs: false });
  seats.forEach((s, i) => figures.paint(i, { ...s.look, size: s.look.size * SEATS[s.car.kind].size }));
  const base = seats.length;
  /** Who drives each parked car off: found when it sets off. */
  const drivers = new Map<number, number | null>();
  const carMatrix = new THREE.Matrix4();
  const sedan = SEATS.car_sedan;

  return {
    update(t, camera) {
      seats.forEach((s, i) => {
        const { x, z, turn } = carAt(s.car);
        if ((x - camera.x) ** 2 + (z - camera.z) ** 2 > NEAR * NEAR) return figures.hide(i);
        placed(carMatrix, x, 0, z, turn);
        const look = s.look;
        // Hands on the wheel; passengers' in their laps, a look out of the window now and then.
        const glance = s.driver ? 0 : Math.sin(t * 0.4 + s.x * 7 + s.z) > 0.7 ? (s.x > 0 ? -0.6 : 0.6) : 0;
        figures.place(i, carMatrix, s.x, s.y, s.z, glance, { ...look, size: look.size * SEATS[s.car.kind].size }, { sitting: true, left: s.driver ? -1.15 : -0.5, right: s.driver ? -1.15 : -0.5 });
      });
      parked.forEach((car, k) => {
        const i = base + k;
        if (car.leaving === undefined || !car.gone) {
          drivers.delete(car.id);
          return figures.hide(i);
        }
        const at = drivingOff(car, t - car.leaving);
        if (!at) return figures.hide(i);
        if (!drivers.has(car.id)) {
          // Whoever just left for their car, now away: the nearest to where it stood.
          const place = car.place;
          let best: number | null = null;
          let bestD = 4;
          town.people.forEach((p, id) => {
            // Away in it now (or just about to be).
            if (!place || (p.pose !== 'hidden' && p.goals[p.goals.length - 1]?.do !== 'away')) return;
            const d = Math.hypot(p.x - place.x, p.z - place.z);
            if (d < bestD) [best, bestD] = [id, d];
          });
          drivers.set(car.id, best);
          const who = best !== null ? town.people[best].persona.look : lookOf(car.id + 7);
          figures.paint(i, { ...who, size: who.size * sedan.size });
        }
        const who = drivers.get(car.id);
        const look = who !== null && who !== undefined ? town.people[who].persona.look : lookOf(car.id + 7);
        placed(carMatrix, at.x, 0, at.z, at.turn);
        figures.place(i, carMatrix, sedan.driver.x, sedan.driver.y, sedan.driver.z, 0, { ...look, size: look.size * sedan.size }, { sitting: true, left: -1.15, right: -1.15 });
      });
      figures.done();
    },
  };
}
