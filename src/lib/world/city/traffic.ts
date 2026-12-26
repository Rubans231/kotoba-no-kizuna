import { random } from '../random';
import { ROAD, SIZE, STREETS } from './plan';

/**
 * The cars: two lanes each way on every street, keeping their distance,
 * stopping at red (the streets along x and along z take turns) and for
 * whoever is standing in the road. Pure, for the scene and the tests.
 */

export type CarKind = 'car_sedan' | 'car_sport' | 'car_van' | 'car_bus';

export interface Car {
  kind: CarKind;
  axis: 'x' | 'z';
  direction: 1 | -1;
  /** The lane, across the axis. */
  across: number;
  /** How far along its lane, in the way it goes. */
  at: number;
  speed: number;
  cruise: number;
  length: number;
  colour: number;
}

const HALF = SIZE / 2;
const GAP = 3;
const BRAKING = 9;
const PULLING = 4.5;
/** Seconds: green, then everyone red for a moment, then the other axis. */
const PHASE = 9;
const CLEARING = 3;
/** Where a car stops, before the crossing's middle. */
const STOP_LINE = ROAD / 2 + 4;

export function greenFor(time: number): 'x' | 'z' | null {
  const t = time % ((PHASE + CLEARING) * 2);
  if (t < PHASE) return 'x';
  if (t >= PHASE + CLEARING && t < PHASE * 2 + CLEARING) return 'z';
  return null;
}

export function makeTraffic(seed: number, density = 1): Car[][] {
  const next = random(seed ^ 0x51f15e);
  const lanes: Car[][] = [];
  for (const axis of ['x', 'z'] as const) {
    for (const street of STREETS) {
      for (const direction of [1, -1] as const) {
        for (const lane of [2.2, 5.4]) {
          const cars: Car[] = [];
          // On the right: which side that is depends on the axis and the way it goes.
          const across = street + lane * direction * (axis === 'x' ? 1 : -1);
          let at = -HALF + next() * 50;
          while (at < HALF - 20) {
            const r = next();
            const kind: CarKind = r < 0.07 ? 'car_bus' : r < 0.22 ? 'car_van' : r < 0.42 ? 'car_sport' : 'car_sedan';
            cars.push({ kind, axis, direction, across, at, speed: 7, cruise: 8 + next() * 5, length: kind === 'car_bus' ? 10 : 4.8, colour: Math.floor(next() * 1000) });
            at += (45 + next() * 150) / density;
          }
          if (cars.length) lanes.push(cars);
        }
      }
    }
  }
  return lanes;
}

export function carAt(car: Car): { x: number; z: number; turn: number } {
  const along = car.at * car.direction;
  return car.axis === 'x' ? { x: along, z: car.across, turn: (car.direction * Math.PI) / 2 } : { x: car.across, z: along, turn: car.direction > 0 ? 0 : Math.PI };
}

/** One tick. `people`: who is not to be run over. `onHit`: the first of them (the player) was, by a car too fast to stop (m/s). */
export function stepTraffic(lanes: Car[][], time: number, dt: number, people: readonly { x: number; z: number }[], onHit?: (speed: number) => void): void {
  const green = greenFor(time);
  for (const lane of lanes) {
    for (let i = 0; i < lane.length; i++) {
      const car = lane[i];
      const front = car.at + car.length / 2;
      // Room to go before it has to stand still.
      let room = 1e6;
      if (lane.length > 1) {
        const ahead = lane[(i + 1) % lane.length];
        let gap = ahead.at - car.at;
        if (gap <= 0) gap += SIZE;
        room = gap - (ahead.length + car.length) / 2 - GAP;
      }
      if (green !== car.axis) {
        for (const street of STREETS) {
          const toLine = street - STOP_LINE - front;
          if (toLine >= -0.4 && toLine < 30) room = Math.min(room, toLine);
        }
      }
      for (let k = 0; k < people.length; k++) {
        const person = people[k];
        const [along, side] = car.axis === 'x' ? [person.x, person.z] : [person.z, person.x];
        if (Math.abs(side - car.across) > 1.6) continue;
        const ahead = along * car.direction - front;
        // Stepped out right in front of a car going fast: it can't stop.
        if (k === 0 && onHit && ahead > -1 && ahead < 0.6 && car.speed > 5) onHit(car.speed);
        if (ahead > -car.length * 0.5 && ahead < 30) room = Math.min(room, ahead - 1.5);
      }
      const allowed = room <= 0.05 ? 0 : Math.min(car.cruise, Math.sqrt(2 * BRAKING * room));
      car.speed = allowed < car.speed ? allowed : Math.min(allowed, car.speed + PULLING * dt);
      car.at += Math.min(car.speed * dt, Math.max(0, room));
    }
    // Off one end, on at the other: the front of the lane goes to its back.
    while (lane[lane.length - 1].at > HALF) {
      const car = lane.pop()!;
      car.at -= SIZE;
      lane.unshift(car);
    }
  }
}

/** Seconds a parked car takes to drive off out of sight. */
export const DRIVING_OFF_S = 14;

/** Where a parked car is `gone` s after it set off (its owner in it, speeding up the way it faces); null once out of sight. Pure. */
export function drivingOff(car: { x: number; z: number; turn: number }, gone: number): { x: number; z: number; turn: number } | null {
  if (gone > DRIVING_OFF_S) return null;
  const along = gone > 0 ? 0.5 * 2.5 * gone * gone : 0;
  return { x: car.x + Math.sin(car.turn) * along, z: car.z + Math.cos(car.turn) * along, turn: car.turn };
}
