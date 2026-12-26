import { describe, expect, it } from 'vitest';
import { cabRoute, newRide, rideOver, routeAt, stepRide } from './cab';
import { kerbNear } from './phone';
import { ROAD, STREETS } from './plan';
import { greenFor } from './traffic';

const onARoad = (p: { x: number; z: number }) => STREETS.some((s) => Math.abs(p.x - s) <= ROAD / 2) || STREETS.some((s) => Math.abs(p.z - s) <= ROAD / 2);

/** Drives a ride to its end (or gives up), the traffic's clock running. */
function drive(ride: ReturnType<typeof newRide>, limit = 600) {
  let t = 0;
  let stoppedAtRed = false;
  while (!rideOver(ride) && t < limit) {
    const before = ride.s;
    stepRide(ride, t, 0.1);
    if (ride.s === before && greenFor(t) === null) stoppedAtRed = true;
    t += 0.1;
  }
  return { t, stoppedAtRed };
}

describe('the cab’s ride', () => {
  const spots: [number, number][] = [[20, 30], [-150, 120], [200, -210], [-40, -250], [90, 95], [250, 250], [-260, 10]];

  it('goes from kerb to kerb along the roads, in its lane, with no U-turns', () => {
    for (const [fx, fz] of spots) {
      for (const [tx, tz] of spots) {
        if (fx === tx && fz === tz) continue;
        const from = kerbNear(fx, fz);
        const to = kerbNear(tx, tz);
        const route = cabRoute(from, to);
        expect(route.points[0]).toEqual({ x: from.x, z: from.z });
        expect(route.points[route.points.length - 1]).toEqual({ x: to.x, z: to.z });
        for (let s = 0; s <= route.length; s += 2) expect(onARoad(routeAt(route, s)), `${fx},${fz} → ${tx},${tz} at ${s}`).toBe(true);
        // Never turned right round: each step goes on, more or less the way the last did.
        for (let k = 2; k < route.points.length; k++) {
          const [a, b, c] = [route.points[k - 2], route.points[k - 1], route.points[k]];
          const dot = (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z);
          expect(dot, `${fx},${fz} → ${tx},${tz} at ${k}`).toBeGreaterThan(-1e-6);
        }
        // It arrives facing the way the traffic goes on that side.
        const end = routeAt(route, route.length - 0.01);
        expect(Math.cos(end.turn - to.turn)).toBeGreaterThan(0.5);
        // Not much longer than the way round the blocks.
        expect(route.length).toBeLessThan(Math.abs(to.x - from.x) + Math.abs(to.z - from.z) + 420);
      }
    }
  });

  it('stops at red and goes on green, and gets there', () => {
    const ride = newRide(cabRoute(kerbNear(-150, 120), kerbNear(200, -210)));
    expect(ride.route.stops.length).toBeGreaterThan(2);
    const { t, stoppedAtRed } = drive(ride);
    expect(rideOver(ride)).toBe(true);
    expect(stoppedAtRed).toBe(true);
    expect(t).toBeLessThan(300);
  });

  it('keeps its distance from a car in its lane', () => {
    const from = kerbNear(20, 30);
    const ride = newRide(cabRoute(from, kerbNear(250, 250)));
    // Driven a little, then a car stands still right ahead of it.
    for (let k = 0; k < 30; k++) stepRide(ride, 0, 0.1);
    const here = routeAt(ride.route, ride.s);
    const car = { x: here.x + Math.sin(here.turn) * 9, z: here.z + Math.cos(here.turn) * 9, length: 4.8 };
    for (let k = 0; k < 100; k++) stepRide(ride, 0, 0.1, [car]);
    const now = routeAt(ride.route, ride.s);
    expect(Math.hypot(car.x - now.x, car.z - now.z)).toBeGreaterThan(4.8);
    expect(ride.speed).toBeLessThan(0.5);
  });

  it('goes straight there when the destination is just ahead', () => {
    // Between two crossings, on the street's west side: going south (+z).
    const from = kerbNear(STREETS[3] - 9, 60);
    const to = { ...from, z: from.z + 38 };
    const route = cabRoute(from, to);
    expect(route.stops).toEqual([]);
    expect(route.length).toBeLessThan(45);
  });
});
