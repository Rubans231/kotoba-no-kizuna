import { describe, expect, it } from 'vitest';
import { PITCH, RAIL_LENGTH, RIVER, SIZE, STREETS, generateCity, railAt } from './plan';
import { STYLES, signWords, styleFor } from './styles';
import type { StyleId } from './styles';
import { carAt, greenFor, makeTraffic, stepTraffic } from './traffic';
import { CitySolids, groundAt, heading } from './walk';

const subject = (name: string, language = '', topics: string[] = []) => ({ name, language, description: '', topics });
const NAMES = ['Greetings', 'Keigo', 'Refusing politely', 'Counters', 'Verbs of giving'];
const city = (seed: number, style: StyleId = 'neon', density = 1) => generateCity({ seed, style, names: NAMES, title: 'Japanese', density });

describe('the city of a subject', () => {
  it.each([
    ['Japanese', 'ja', 'neon'], ['French', 'fr', 'boulevard'], ['Arabic', 'ar', 'oasis'], ['Optics', '', 'future'], ['Programming in Rust', '', 'future'],
    ['Human anatomy', '', 'garden'], ['Organic chemistry', '', 'garden'], ['Microeconomics', '', 'finance'], ['Economics', '', 'finance'],
    ['World history', '', 'boulevard'], ['Art', '', 'boulevard'], ['Artificial intelligence', '', 'future'], ['Cooking', '', 'metro'],
  ])('%s (%s) is %s', (name, language, style) => {
    expect(styleFor(subject(name, language))).toBe(style);
  });

  it('goes by the topics when the name says nothing', () => {
    expect(styleFor(subject('Exam in May', '', ['Calculus', 'Linear algebra']))).toBe('future');
  });

  it('has signs in the language being learned', () => {
    expect(signWords('neon', 'ja')).toContain('本屋');
    expect(signWords('neon', 'ko')).toContain('서점');
    expect(signWords('future', '')).toContain('LAB');
  });
});

describe('a city from a seed', () => {
  it('is the same for the same seed, and another for another', () => {
    expect(city(42)).toEqual(city(42));
    expect(city(43).buildings).not.toEqual(city(42).buildings);
  });

  it('has the middle and a district for each topic, at most eight', () => {
    expect(city(7).districts.map((d) => d.name)).toEqual(['Japanese', ...NAMES]);
    const many = generateCity({ seed: 7, style: 'metro', title: 'X', names: Array.from({ length: 20 }, (_, i) => `T${i}`) });
    expect(many.districts).toHaveLength(9);
    expect(new Set(many.districts.map((d) => `${d.x},${d.z}`)).size).toBe(9);
  });

  it('leaves the streets and the river free of buildings, in every style', () => {
    for (const style of Object.keys(STYLES) as StyleId[]) {
      for (const seed of [1, 2, 3, 4]) {
        for (const b of city(seed, style, seed === 4 ? 3 : 1).buildings) {
          for (const street of STREETS) {
            expect(Math.abs(b.x - street) - b.w / 2).toBeGreaterThanOrEqual(8);
            expect(Math.abs(b.z - street) - b.d / 2).toBeGreaterThanOrEqual(8);
          }
          expect(b.z + b.d / 2 <= RIVER.from || b.z - b.d / 2 >= RIVER.to).toBe(true);
        }
      }
    }
  });

  it('lets you stand where you start, where the map takes you and where someone waits', () => {
    for (const style of Object.keys(STYLES) as StyleId[]) {
      for (let seed = 1; seed <= 8; seed++) {
        const plan = city(seed, style);
        const solids = new CitySolids(plan);
        for (const at of [plan.spawn, ...plan.districts.flatMap((d) => [d.arrive, d.spot])]) {
          expect(solids.move(at.x, at.z, 0, 0, 0.35), `${style} ${seed}`).toEqual(at);
        }
      }
    }
  });
});

describe('walking', () => {
  it('D is the camera’s right and A its left, from every side', () => {
    for (const yaw of [0, 1, 2.5, -2, Math.PI]) {
      const ahead = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
      const right = { x: -ahead.z, z: ahead.x };
      const go = (forward: number, strafe: number) => ({ x: Math.sin(heading(yaw, forward, strafe)), z: Math.cos(heading(yaw, forward, strafe)) });
      const dot = (a: { x: number; z: number }, b: { x: number; z: number }) => a.x * b.x + a.z * b.z;
      expect(dot(go(1, 0), ahead)).toBeCloseTo(1);
      expect(dot(go(0, 1), right)).toBeCloseTo(1);
      expect(dot(go(0, -1), right)).toBeCloseTo(-1);
    }
  });

  it('stops at a wall, even in one long frame, and the camera stays in front of it', () => {
    const plan = city(3);
    const solids = new CitySolids(plan);
    const tower = plan.buildings.find((b) => b.x === 0 && b.z === -12)!;
    const wall = tower.z + tower.d / 2;
    expect(solids.move(6, wall + 2, 0, -8, 0.35).z).toBeGreaterThanOrEqual(wall + 0.35 - 1e-6);
    expect(solids.clearTo({ x: 6, y: 2, z: wall + 2 }, { x: 6, y: 4, z: wall - 6 })).toBeLessThan(0.3);
  });

  it('crosses the river by a bridge only', () => {
    const solids = new CitySolids({ solids: [] });
    const middle = (RIVER.from + RIVER.to) / 2;
    expect(solids.move(0, RIVER.from - 1, 0, 20, 0.35).z).toBeLessThan(RIVER.from);
    expect(solids.move(PITCH / 2, RIVER.from - 1, 0, 40, 0.35).z).toBeGreaterThan(middle);
  });

  it('steps up the kerb', () => {
    expect(groundAt(0, 0)).toBeGreaterThan(0);
    expect(groundAt(PITCH / 2, 0)).toBe(0);
  });
});

describe('traffic', () => {
  it('keeps its distance and stays in the city', () => {
    const lanes = makeTraffic(5);
    for (let t = 0; t < 120; t += 1 / 20) stepTraffic(lanes, t, 1 / 20, []);
    for (const lane of lanes) {
      for (let i = 0; i + 1 < lane.length; i++) expect(lane[i + 1].at - lane[i].at).toBeGreaterThanOrEqual((lane[i].length + lane[i + 1].length) / 2);
      for (const car of lane) expect(Math.abs(car.at)).toBeLessThanOrEqual(SIZE);
    }
  });

  it('takes turns at the lights', () => {
    expect([greenFor(1), greenFor(10), greenFor(13), greenFor(22)]).toEqual(['x', null, 'z', null]);
  });

  it('stops for someone standing in the road', () => {
    const lane = makeTraffic(5).find((cars) => cars[0].axis === 'x')!;
    const car = lane[0];
    lane.length = 1;
    car.at = -20;
    const front = carAt({ ...car, at: car.at + 20 });
    for (let t = 0; t < 8; t += 1 / 30) stepTraffic([lane], 1, 1 / 30, [front]);
    expect(car.at + car.length / 2).toBeLessThanOrEqual(0);
    expect(car.speed).toBeLessThan(0.5);
  });

  it('the train’s loop is closed and has no jumps', () => {
    let before = railAt(0);
    for (let s = 1; s <= RAIL_LENGTH; s++) {
      const now = railAt(s);
      expect(Math.hypot(now.x - before.x, now.z - before.z)).toBeLessThan(1.2);
      before = now;
    }
    const end = railAt(RAIL_LENGTH - 0.001);
    expect(Math.hypot(end.x - railAt(0).x, end.z - railAt(0).z)).toBeLessThan(0.1);
  });

  it('lets you walk against anything round without shaking: what you want is kept, and you slide or stand', () => {
    const plan = city(5);
    const solids = new CitySolids(plan);
    const machines = plan.solids.filter((s) => 'r' in s && Math.abs(s.r - 0.55) < 0.01).slice(0, 24);
    expect(machines.length).toBeGreaterThan(10);
    for (const machine of machines)
      for (let a = 0; a < 16; a++)
        for (const off of [-0.4, 0, 0.2]) {
          const [sin, cos] = [Math.sin((a / 8) * Math.PI), Math.cos((a / 8) * Math.PI)];
          let at = { x: machine.x - sin * 2.2 + cos * off, z: machine.z - cos * 2.2 - sin * off };
          let [speed, change, shakes] = [0, 0, 0];
          for (let k = 0; k < 150; k++) {
            const next = solids.move(at.x, at.z, (sin * 3.6) / 60, (cos * 3.6) / 60, 0.35);
            const now = Math.hypot(next.x - at.x, next.z - at.z) * 60;
            if (k > 60 && (now - speed) * change < 0 && Math.min(Math.abs(now - speed), Math.abs(change)) > 0.1) shakes++;
            [change, speed, at] = [now - speed, now, next];
          }
          expect(shakes).toBeLessThan(3);
        }
  });
});
