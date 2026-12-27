import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { bobAt, footAt, strideAt } from './gait';
import { Leg } from './legs';
import { loadHero } from './model';
import { Springs } from './springs';
import type { Capsule, SpringLook } from './springs';

/**
 * The main character, alive: standing with their weight on one leg and
 * looking about, walking, running and sprinting with feet that stay where they
 * land, leaning into turns, jumping and landing, sitting, punching, waving,
 * holding things; their hair, the cord in it and the coat swinging after them;
 * blinking, looking where they look, and smiling.
 */

export interface Motion {
  /** m/s over the ground. */
  speed: number;
  /** rad/s, positive to their left. */
  turning: number;
  airborne: boolean;
  /** m/s upwards. */
  rising: number;
  /** Where to look, from straight ahead, radians. */
  look: number;
  /** Sitting on something; the scene lowers the body onto it (SEAT_DROP). */
  sitting?: boolean;
  /** A punch thrown, 0 to 1 (out and back). */
  punch?: number;
  /** Waving, 0 to 1 (up, to and fro, and down). */
  wave?: number;
  /** Something held up in the right hand, or in both arms. */
  holding?: 'hand' | 'arms';
}

export interface Hero {
  readonly root: THREE.Group;
  /** Where what they hold is, in the world. */
  readonly hand: THREE.Vector3;
  update(t: number, dt: number, motion: Motion): void;
}

/** Sitting, the body is this much lower than standing (the scene's; the feet are on the floor below). */
export const SEAT_DROP = 0.42;
/** The arms are modelled held out (ARM_OUT in scripts/blender/hero/rig.py): this lets them hang. */
const ARMS_DOWN = 0.5;
const FAST = 9.5;

const HAIR: SpringLook = { stiff: 420, drag: 9, weight: 4, air: 7, radius: 0.012 };
const LOCKS: SpringLook = { stiff: 900, drag: 13, weight: 2, air: 6, radius: 0.01 };
const TAIL: SpringLook = { stiff: 230, drag: 7, weight: 8, air: 2.6, radius: 0.03 };
const CORD: SpringLook = { stiff: 130, drag: 6, weight: 9, air: 2, radius: 0.01 };
const COAT: SpringLook = { stiff: 190, drag: 7, weight: 7, air: 1.9, radius: 0.018 };

const { lerp, clamp, smoothstep } = THREE.MathUtils;
/** 0, up to 1 and held, and back to 0. */
const held = (t: number, ramp: number) => smoothstep(t, 0, ramp) * (1 - smoothstep(t, 1 - ramp, 1));

type Idle = 'stretch' | 'headphones' | 'cuff';
const IDLES: { kind: Idle; seconds: number }[] = [
  { kind: 'headphones', seconds: 3.4 },
  { kind: 'stretch', seconds: 4.2 },
  { kind: 'cuff', seconds: 3 },
];

export async function makeHero(stage: Stage, accent: string): Promise<Hero> {
  const model = await loadHero(stage, accent);
  const root = new THREE.Group();
  const leaning = new THREE.Group();
  leaning.add(model.root);
  root.add(leaning);

  const euler = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const pose = (name: string, x = 0, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ') => {
    const { object, turn } = model.bone(name);
    object.quaternion.copy(turn).multiply(quaternion.setFromEuler(euler.set(x, y, z, order)));
  };
  const hips = model.bone('hips');
  const legs = { L: new Leg(model, 'L'), R: new Leg(model, 'R') };
  const ankleRest = model.bone('legL').place.clone().add(hips.place).add(model.bone('kneeL').place).add(model.bone('footL').place);

  const springs = new Springs();
  const between = (from: string, to: string, radius: number): Capsule => ({ from: model.bone(from).object, to: model.bone(to).object, radius });
  const back = [between('chest', 'neck', 0.105), between('hips', 'chest', 0.118)];
  const legsIn = [between('legL', 'kneeL', 0.078), between('legR', 'kneeR', 0.078), between('kneeL', 'footL', 0.058), between('kneeR', 'footR', 0.058)];
  springs.add(model.chain('tail'), TAIL, back);
  for (const side of ['L', 'R']) {
    springs.add(model.chain(`cord${side}`), CORD, back);
    springs.add(model.chain(`side${side}`), HAIR);
    for (const k of ['a', 'b', 'c']) springs.add(model.chain(`coat${side}${k}`), COAT, legsIn);
  }
  for (const k of ['M', 'L', 'R']) {
    springs.add(model.chain(`fringe${k}`), LOCKS);
    springs.add(model.chain(`back${k}`), LOCKS);
  }

  const hand = new THREE.Vector3();
  const grip = new THREE.Vector3(0, -0.09, 0.01);
  const target = new THREE.Vector3();
  const wind = new THREE.Vector3();
  let phase = 0;
  let pace = 0;
  let air = 0;
  let sit = 0;
  let landing = 0;
  let lean = 0;
  let push = 0;
  let look = 0;
  let hold = 0;
  let both = 0;
  let effort = 0;
  let wasAirborne = false;
  let before = 0;
  let blinkIn = 2;
  let idleIn = 7;
  let idle: { kind: Idle; at: number; seconds: number } | null = null;
  let glance = { x: 0, y: 0, in: 1 };

  /** An arm: forward (-) and back (+) at the shoulder, away from the body, turned in, bent at the elbow. */
  const arm = (side: 'L' | 'R', swing: number, away: number, turn: number, elbow: number, curl: number) => {
    const s = side === 'L' ? 1 : -1;
    pose(`arm${side}`, swing, turn * s, (away - ARMS_DOWN) * s, 'ZXY');
    pose(`elbow${side}`, -elbow, 0, 0);
    pose(`hand${side}`, -0.05, 0, -0.06 * s);
    pose(`fingers${side}`, 0, 0, -curl * 0.9 * s);
    pose(`tips${side}`, 0, 0, -curl * 1.1 * s);
    pose(`thumb${side}`, curl * 0.5, 0, -curl * 0.4 * s);
  };

  return {
    root,
    hand,
    update(t, dt, { speed, turning, airborne, rising, look: wanted, sitting = false, punch = 0, wave = 0, holding }) {
      const ease = (rate: number) => 1 - Math.exp(-rate * dt);
      pace += (speed - pace) * ease(14);
      air += (Number(airborne) - air) * ease(airborne ? 14 : 18);
      sit += (Number(sitting) - sit) * ease(7);
      hold += (Number(holding !== undefined) - hold) * ease(8);
      both += (Number(holding === 'arms') - both) * ease(8);
      if (wasAirborne && !airborne) landing = 1;
      wasAirborne = airborne;
      landing = Math.max(0, landing - dt * 3.6);
      const crouch = Math.sin(Math.min(1, landing * 1.15) * Math.PI) * (1 - smoothstep(pace, 2, 8) * 0.55);
      // Speeding up leans forward, stopping leans back.
      const change = dt > 0 ? clamp((speed - before) / dt, -30, 30) : 0;
      before = speed;
      push += (change * 0.012 - push) * ease(5);

      const walk = smoothstep(pace, 0.15, 1.4) * (1 - sit);
      const run = smoothstep(pace, 1.8, 4);
      const sprint = smoothstep(pace, 4.6, FAST - 0.5);
      effort += (sprint - effort) * ease(sprint > effort ? 0.35 : 0.2);
      const still = (1 - walk) * (1 - air);
      const stride = strideAt(pace);
      phase = (phase + dt * stride.cadence * (1 - air * 0.75) * smoothstep(pace, 0, 0.4)) % 1;
      const swing = Math.sin((phase - stride.duty / 2 + 0.25) * Math.PI * 2);

      // --- Standing: the weight on one leg, then the other; breathing. ---
      const breath = Math.sin(t * (1.7 + effort * 2.6)) * (0.5 + effort * 0.8);
      const weight = Math.sin(t * 0.23) > 0 ? 1 : -1;
      const shifted = still * (1 - sit) * Math.tanh(Math.sin(t * 0.23) * 5);

      // --- The hips, carried by the legs. ---
      const ground = sit * SEAT_DROP;
      const bob = bobAt(phase, pace, stride) * walk * (1 - air);
      const low = walk * lerp(0.014, lerp(0.05, 0.085, sprint), run) + crouch * 0.2 + still * 0.012 + air * 0.02;
      hips.object.position.set(hips.place.x + shifted * 0.024, hips.place.y - low + bob + breath * 0.0012 * still, hips.place.z + walk * run * 0.02 - crouch * 0.03);
      const twist = swing * walk * lerp(0.1, lerp(0.16, 0.22, sprint), run) * (1 - air);
      const forward = walk * lerp(0.03, lerp(0.22, 0.46, sprint), run) + clamp(push, -0.22, 0.3) + crouch * 0.28 + air * 0.06;
      const roll = Math.cos((phase - stride.duty / 2) * Math.PI * 2) * walk * 0.045 * (1 - air) + shifted * 0.05;
      pose('hips', forward * 0.35 - sit * 0.12, twist, roll);

      // --- The feet. ---
      for (const [side, s, offset] of [['L', 1, 0], ['R', -1, 0.5]] as const) {
        const foot = footAt(phase + offset, pace, stride);
        const out = lerp(0.16 + (weight === s ? 0 : 0.1) * still, 0.04, walk);
        const narrow = lerp(1.05, lerp(0.72, 0.42, run), walk);
        const rest = still * (shifted * s < 0 ? Math.abs(shifted) : 0);
        target.set(
          ankleRest.x * narrow * s + s * rest * 0.045,
          ankleRest.y + foot.y * walk,
          ankleRest.z + foot.z * walk + rest * 0.085 - (1 - rest) * still * 0.015,
        );
        let pitch = foot.pitch * walk;
        let toe = foot.toe * walk;
        if (air > 0.001) {
          // Up: one knee high, the other leg trailing. Down: both reaching for the ground.
          const up = smoothstep(rising, -3, 4);
          const lead = s === 1;
          const ax = ankleRest.x * 0.85 * s;
          const ay = ankleRest.y + lerp(lead ? 0.12 : 0.06, lead ? 0.42 : 0.2, up);
          const az = ankleRest.z + lerp(lead ? 0.16 : -0.1, lead ? 0.06 : -0.42, up);
          target.lerp(wind.set(ax, ay, az), air);
          pitch = lerp(pitch, lerp(0.25, lead ? 0.5 : 1.1, up), air);
          toe = lerp(toe, 0, air);
        }
        if (sit > 0.001) {
          target.lerp(wind.set(ankleRest.x * 1.25 * s, ankleRest.y + ground, ankleRest.z + 0.4 + (s === 1 ? 0.05 : -0.03)), sit);
          pitch *= 1 - sit;
          toe *= 1 - sit;
        }
        legs[side].reach(target, out * s, pitch, toe);
      }

      // --- The trunk, against the hips. ---
      const counter = -twist * lerp(1.2, 1.9, run);
      const jab = Math.sin(Math.min(1, punch) * Math.PI);
      pose('spine', forward * 0.4 + sit * 0.1 - breath * 0.004, counter * 0.4 + jab * 0.25, -roll * 0.8);
      pose('chest', forward * 0.25 + breath * 0.012 + sit * 0.05, counter * 0.6 + jab * 0.4, -roll * 0.7);
      for (const [side, s] of [['L', 1], ['R', -1]] as const) pose(`shoulder${side}`, 0, 0, s * (breath * 0.012 + air * 0.12 - 0.02));

      // --- Now and then, standing about, something to do with the hands. ---
      const busy = walk > 0.05 || air > 0.05 || sit > 0.05 || punch > 0 || wave > 0 || hold > 0.05;
      if (busy) {
        idle = null;
        idleIn = 6 + Math.random() * 5;
      } else if (idle) {
        idle.at += dt / idle.seconds;
        if (idle.at >= 1) idle = null;
      } else if ((idleIn -= dt) < 0) {
        idle = { ...IDLES[Math.floor(Math.random() * IDLES.length)], at: 0 };
        idleIn = 9 + Math.random() * 9;
      }
      const doing = (kind: Idle) => (idle?.kind === kind ? held(idle.at, 0.26) : 0);
      const stretch = doing('stretch');
      const phones = doing('headphones');
      const cuff = doing('cuff');

      // --- The arms. ---
      for (const [side, s] of [['L', 1], ['R', -1]] as const) {
        const right = side === 'R';
        // With the other leg.
        const go = swing * s * walk * (1 - air);
        let fore = go * lerp(0.28, lerp(0.72, 1.02, sprint), run) + run * walk * 0.12 + 0.04 * still;
        let away = 0.13 + run * walk * 0.08 + air * 0.5 + breath * 0.008 + stretch * 0.2 + (shifted * s > 0 ? 0.04 : 0);
        let turned = -0.25 * still - run * walk * 0.3;
        let elbow = lerp(0.2, lerp(1.25, 1.55, sprint), walk * run) + walk * (1 - run) * 0.18 + Math.max(0, -go) * 0.5 + air * 0.55 + crouch * 0.3;
        let curl = lerp(0.28, 0.95, run * walk) + air * -0.1;
        fore = lerp(fore, -0.2 + (s === 1 ? -0.15 : 0.25), air);
        fore = lerp(fore, -0.42, sit);
        elbow = lerp(elbow, 0.72, sit);
        // Stretching: both arms up overhead.
        fore = lerp(fore, -2.85, stretch);
        elbow = lerp(elbow, 0.35, stretch);
        if (right) {
          // A hand to the headphones, listening.
          fore = lerp(fore, -1.05, phones);
          elbow = lerp(elbow, 2.25, phones);
          away = lerp(away, 0.35, phones);
          turned = lerp(turned, 0.25, phones);
          fore = lerp(fore, -0.62, cuff);
          elbow = lerp(elbow, 1.5, cuff);
          turned = lerp(turned, 1.0, cuff);
          // Something held is held up before them.
          fore = lerp(fore, -0.35 + go * 0.25, hold);
          elbow = lerp(elbow, 1.15, hold);
          curl = lerp(curl, 0.85, hold);
          const up = held(wave, 0.2);
          fore = lerp(fore, -0.25, up);
          away = lerp(away, 1.25, up);
          // The forearm up, and to and fro.
          turned = lerp(turned, 1.75, up);
          elbow = lerp(elbow, 1.75 + Math.sin(t * 10) * 0.28, up);
          curl = lerp(curl, 0.05, up);
          fore = lerp(fore, -1.62, jab);
          elbow = lerp(elbow, 0.05, jab);
          curl = lerp(curl, 1.3, Math.min(1, jab * 3));
        } else {
          fore = lerp(fore, -0.35 + go * 0.25, both);
          elbow = lerp(elbow, 1.15, both);
          fore = lerp(fore, -0.72, cuff);
          elbow = lerp(elbow, 1.35, cuff);
          turned = lerp(turned, 0.85, cuff);
          // The guard stays up while the other hits.
          fore = lerp(fore, -0.7, jab);
          elbow = lerp(elbow, 2.0, jab);
          curl = lerp(curl, 1.2, jab);
        }
        arm(side, fore, away, turned, elbow, curl);
      }

      // --- The head and the face. ---
      glance.in -= dt;
      if (glance.in < 0) glance = { x: (Math.random() - 0.5) * 1.3, y: (Math.random() - 0.5) * 0.5, in: 0.7 + Math.random() * 2.6 };
      const about = Math.sin(t * 0.29) * 0.2 + Math.sin(t * 0.53) * 0.08;
      const to = clamp(wanted, -1.15, 1.15);
      look += (to * (1 - run * 0.6) + about * still * (Math.abs(to) < 0.3 ? 1 : 0.3) + clamp(turning * 0.07, -0.35, 0.35) * walk - look) * ease(5);
      pose('neck', -forward * 0.35 - 0.02, look * 0.4 - counter * 0.3, -roll * 0.2);
      pose('head', -forward * 0.5 + crouch * 0.12 + breath * 0.006 - stretch * 0.22 + cuff * 0.32 + sit * 0.06, look * 0.6 - counter * 0.3, -roll * 0.4 - phones * 0.12 + shifted * 0.03);

      blinkIn -= dt;
      // Now and then twice.
      if (blinkIn < -0.16) blinkIn = Math.random() < 0.18 ? 0.12 : 1.6 + Math.random() * 3.4;
      const lids = blinkIn < 0 ? Math.sin((-blinkIn / 0.16) * Math.PI) : 0;
      model.express({
        blink: Math.max(Math.min(1, lids * 1.25), stretch * 0.95, phones * 0.9),
        smile: clamp(still * 0.35 + held(wave, 0.15) + phones + sit * 0.5 - jab, 0, 1),
        open: clamp(smoothstep(effort, 0.45, 0.9) * 0.7 + air * smoothstep(rising, 1, 4) * 0.8 + held(wave, 0.2) * 0.8 + jab, 0, 1) * (1 - stretch),
        brows: held(wave, 0.2) * 0.8 + air * 0.5 - jab - sprint * 0.35,
        gazeX: clamp((to - look) * 0.8 + glance.x * still, -1, 1),
        gazeY: glance.y * still - cuff * 0.8,
      });

      lean += (clamp(-turning * 0.04, -0.26, 0.26) * walk * (0.25 + run * 0.75) - lean) * ease(7);
      leaning.rotation.z = lean;

      // --- What hangs on them, and where the hand is. ---
      root.updateMatrixWorld(true);
      wind.set(Math.sin(t * 0.7) * 0.35 + Math.sin(t * 2.3) * 0.2, 0, Math.cos(t * 0.5) * 0.3 + Math.sin(t * 1.9) * 0.2);
      // On a seat the coat lies on it.
      springs.update(dt, root, wind, root.position.y + (sit > 0.5 ? 0.8 : 0.02));
      hand.copy(grip).applyMatrix4(model.bone('handR').object.matrixWorld);
    },
  };
}
