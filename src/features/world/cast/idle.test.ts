import { describe, expect, it } from 'vitest';
import { random as seeded } from '../../../lib/world/random';
import { ACTS, Idling, during } from './idle';
import type { Act, Channel } from './idle';

describe('standing about', () => {
  it('moves as a hand does: from rest, to rest', () => {
    expect([during(0), during(0.5), during(1)]).toEqual([0, 1, 0]);
    let last = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      const now = during(t);
      expect(Math.abs(now - last)).toBeLessThan(0.08);
      last = now;
    }
    expect(during(0.01)).toBeLessThan(0.001);
  });

  it('changes how they stand, does something now and then, and never the same twice running', () => {
    const idle = new Idling({ stances: ['easy', 'hip'], acts: ['hair', 'look', 'cuff'], smile: 0, sway: 1 }, seeded(3));
    const done: Act[] = [];
    const stood = new Set<string>();
    let still = 0;
    for (let t = 0; t < 240; t += 1 / 30) {
      const before = idle.act;
      idle.step(1 / 30, false);
      if (idle.act && idle.act !== before) done.push(idle.act);
      if (!idle.act) still += 1 / 30;
      stood.add(idle.stance);
    }
    expect(stood.size).toBe(2);
    expect(done.length).toBeGreaterThan(8);
    done.forEach((act, k) => k && expect(act).not.toBe(done[k - 1]));
    // Mostly just standing there.
    expect(still).toBeGreaterThan(120);
  });

  it('begins and ends every act as they stood, and never jerks a part on the way', () => {
    const channels: Channel[] = ['hand', 'side', 'dip', 'toes', 'bend', 'turn', 'lean', 'shrug', 'nod', 'look', 'tilt'];
    for (const act of Object.keys(ACTS) as Act[]) {
      const idle = new Idling({ stances: ['easy'], acts: [act], smile: 0, sway: 1 }, seeded(2));
      idle.begin(act);
      expect(channels.map((c) => idle.move(c))).toEqual(channels.map(() => 0));
      let last = channels.map(() => 0);
      while (idle.act) {
        idle.step(1 / 60, false);
        const now = channels.map((c) => idle.move(c));
        now.forEach((v, k) => expect(Math.abs(v - last[k]), `${act} ${channels[k]}`).toBeLessThan(0.07));
        last = now;
      }
      last.forEach((v) => expect(Math.abs(v)).toBeLessThan(0.01));
    }
  });

  it('stops at once when there is something to do', () => {
    const idle = new Idling({ stances: ['easy'], acts: ['stretch'], smile: 0, sway: 1 }, seeded(1));
    for (let t = 0; t < 11; t += 0.1) idle.step(0.1, false);
    expect(idle.act).toBe('stretch');
    while (idle.move('hand') < 0.9) idle.step(0.05, false);
    const before = idle.move('shrug');
    idle.step(0.02, true);
    expect(idle.act).toBeNull();
    // Let go, not dropped.
    expect(Math.abs(idle.move('shrug') - before)).toBeLessThan(0.05);
    for (let k = 0; k < 15; k++) idle.step(0.02, true);
    expect(idle.move('shrug')).toBe(0);
    expect(ACTS.stretch).toBeGreaterThan(3);
  });
});
