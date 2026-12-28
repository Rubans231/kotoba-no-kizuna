import * as THREE from 'three';
import type { Stage } from '../../scene3d/engine/stage';
import { Feet } from './feet';
import { runningAt, sprintingAt } from './gait';
import { Flesh } from './flesh';
import type { FleshLook } from './flesh';
import { Idling, STANCES, during } from './idle';
import type { Act, ArmRest, FootRest, Manner, StanceName } from './idle';
import { Cloth } from './cloth';
import type { ClothLook } from './cloth';
import { EyeLights } from './eyes';
import { Loose } from './keys';
import { Arm, Leg } from './limbs';
import { loadModel } from './model';
import type { CastName } from './model';
import { poseAt, standing as standingPose } from './poses';
import { Springs } from './springs';
import { Strands } from './strands';
import type { StrandLook } from './strands';
import type { Capsule, Drape, SpringLook } from './springs';

/**
 * Someone of the cast, alive: the main character or a companion. They stand
 * with their weight on one leg, shift, and do small things with their hands;
 * walk, jog and sprint from the hips, the chest and the head steady over them
 * (poses.ts); brake through the slower gaits and step to a stand; jump and
 * land, sit, punch, wave, hold things. Nothing of them is stiff: the chest,
 * the head and each part of an arm goes after what moves it a little late, and
 * a little too far (Loose). Hair and cloth swing after them; they blink, look
 * where they look, and smile.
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
  /** Talking: the mouth moves. */
  talking?: boolean;
  /** To do this (once, when it changes), or to stand like this, instead of what they would by themselves. */
  act?: Act;
  stance?: StanceName;
}

export interface Figure {
  readonly root: THREE.Group;
  /** Where what they hold is, in the world. */
  readonly hand: THREE.Vector3;
  update(t: number, dt: number, motion: Motion): void;
  /** How much of them is drawn, 0 to 1: for a camera that is too near. */
  show(share: number): void;
}

/** Sitting, the body is this much lower than standing (the scene's; the feet are on the floor below). */
export const SEAT_DROP = 0.42;
/** And its middle this far before the middle of the seat, m. */
export const SEAT_AHEAD = 0.05;
/** How high what they sit on is, m. */
const SEAT_TOP = 0.5;
/** The hips never sink further than this for a foot that is far away, m: it comes along instead. */
const LOWEST = 0.13;
/** The arms are modelled held out (ARM_OUT in scripts/blender/people/rig.py): this lets them hang. */
const ARMS_DOWN = 0.53;
/** And the shoulders: as modelled they are a little up, as if held. */
const SHOULDERS_DOWN = -0.075;

/** How each chain swings, by the start of its name, and what it is kept out of. */
const SPRINGS: [string, SpringLook, 'head' | 'back' | 'legs'][] = [
  ['fringe', { stiff: 620, drag: 16, weight: 1.5, air: 3.2, radius: 0.006, limit: 0.3, follow: 0.94 }, 'head'],
  ['back', { stiff: 360, drag: 12, weight: 2.5, air: 3.4, radius: 0.008, limit: 0.42, follow: 0.9 }, 'back'],
  ['side', { stiff: 300, drag: 10, weight: 5, air: 1.5, radius: 0.008, limit: 0.5, follow: 0.88 }, 'back'],
  ['tail', { stiff: 130, drag: 8, weight: 8.5, air: 1.9, radius: 0.05, limit: 0.62, follow: 0.82 }, 'back'],
  ['long', { stiff: 120, drag: 7, weight: 7, air: 2.1, radius: 0.02, limit: 0.5, follow: 0.84 }, 'back'],
  ['cord', { stiff: 110, drag: 6, weight: 8, air: 1.9, radius: 0.006, limit: 0.8, follow: 0.82 }, 'back'],
  ['knot', { stiff: 420, drag: 9, weight: 6, air: 2.2, radius: 0.012, limit: 0.7, follow: 0.85 }, 'back'],
  ['strap', { stiff: 260, drag: 7, weight: 7, air: 1.2, radius: 0.01, limit: 0.8, follow: 0.85 }, 'legs'],
  ['coat', { stiff: 170, drag: 8, weight: 6, air: 1.7, radius: 0.018, limit: 0.7, follow: 0.86 }, 'legs'],
  ['skirt', { stiff: 170, drag: 13, weight: 11, air: 1.1, radius: 0.012, limit: 0.85, follow: 0.9 }, 'legs'],
];

/** Skirts that are one cloth, by the start of their columns' names: short, light and pleated. (A long one hangs on chains of its own: SPRINGS.) */
const SKIRTS: [string, ClothLook][] = [
  ['pleat', { stiff: [320, 95], drag: 4.6, weight: 11, air: 1.5, follow: 0.78, ride: 0.9, open: 0.026, thigh: [0.100, 0.086] }],
];

/** Hair that is animated strand by strand, by the start of its name; what it keeps out of. (The companions' is one mass: SPRINGS.) */
const HAIR: [string, StrandLook, 'head' | 'back'][] = [
  // A bang moves a little, and comes back; what frames the face stays there.
  ['hairfringe', { stiff: [900, 520], drag: 11, weight: 3, air: 2.2, follow: 0.94, ride: 0.8, bend: 0.26, loose: 0.6, radius: 0.005 }, 'head'],
  ['haircheek', { stiff: [1100, 900], drag: 10, weight: 7, air: 1.1, follow: 0.9, ride: 0.85, bend: 0.22, loose: 0.6, radius: 0.006 }, 'head'],
  // Behind, to the collar: short, and heavy together.
  ['hairnape', { stiff: [700, 420], drag: 8, weight: 8, air: 1.0, follow: 0.8, ride: 0.86, bend: 0.28, loose: 0.8, radius: 0.010 }, 'back'],
  ['hairside', { stiff: [420, 40], drag: 6.5, weight: 9.8, air: 0.95, follow: 0.7, ride: 0.84, bend: 0.34, loose: 0.9, radius: 0.010 }, 'back'],
  ['hairtail', { stiff: [620, 18], drag: 5.2, weight: 9.8, air: 1.7, follow: 0.5, ride: 0.8, bend: 0.36, loose: 1.1, radius: 0.014 }, 'back'],
];

/** What is soft of someone, by the start of its name. */
const SOFT: [string, FleshLook][] = [
  ['bust', { under: [3.4, 0.26, 0.55, 0.024], over: [2.5, 0.17, 0.8, 0.036] }],
  ['seat', { under: [3.6, 0.28, 0.5, 0.02], over: [2.8, 0.19, 0.75, 0.032] }],
  ['thigh', { under: [4.4, 0.26, 0.42, 0.012], over: [3.6, 0.2, 0.6, 0.018] }],
];

/** How each of them stands about. */
const MANNERS: Partial<Record<string, Manner>> = {
  hero: { stances: ['easy', 'other', 'hip', 'behind'], acts: ['hair', 'look', 'stretch', 'cuff', 'heels', 'sway'], smile: 0.7, sway: 1 },
  aoi_grammar: { stances: ['neat', 'easy'], acts: ['hair', 'look', 'heels'], smile: 0.45, sway: 0.55 },
  rin_slang: { stances: ['both', 'hip', 'other', 'behind'], acts: ['stretch', 'look', 'cuff', 'heels', 'sway'], smile: 1, sway: 0.8 },
  yui_kanji: { stances: ['hip', 'easy', 'other'], acts: ['look', 'cuff', 'hair'], smile: 0.4, sway: 0.65 },
  sora_news: { stances: ['neat', 'hip', 'easy'], acts: ['hair', 'look', 'heels'], smile: 0.9, sway: 0.7 },
};
const PLAIN: Manner = { stances: ['easy', 'other'], acts: ['look'], smile: 0.3, sway: 0.5 };

const { lerp, clamp, smoothstep } = THREE.MathUtils;
/** A little movement that never repeats: slow, about 1 at most. */
const drift = (t: number, k: number) => Math.sin(t * 0.61 + k * 1.7) * 0.5 + Math.sin(t * 0.37 + k * 3.1) * 0.35 + Math.sin(t * 1.13 + k * 5.3) * 0.15;

export async function makeFigure(stage: Stage, name: CastName, accent: string): Promise<Figure> {
  const model = await loadModel(stage, name, accent);
  const manner = MANNERS[name] ?? PLAIN;
  const root = new THREE.Group();
  const leaning = new THREE.Group();
  leaning.add(model.root);
  root.add(leaning);

  const euler = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  const pose = (called: string, x = 0, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ') => {
    const { object, turn } = model.bone(called);
    object.quaternion.copy(turn).multiply(quaternion.setFromEuler(euler.set(x, y, z, order)));
  };
  const hips = model.bone('hips');
  const head = model.bone('head').object;
  const chest = model.bone('chest').object;
  const spine = model.bone('spine');
  const legs = { L: new Leg(model, 'L'), R: new Leg(model, 'R') };
  const arms = { L: new Arm(model, 'L'), R: new Arm(model, 'R') };
  const ankle = model.bone('legL').place.clone().add(hips.place).add(model.bone('kneeL').place).add(model.bone('footL').place);
  const hipSocket = model.bone('legL').place;

  const springs = new Springs();
  const between = (from: string, to: string, radius: number): Capsule => ({ from: model.bone(from).object, to: model.bone(to).object, radius });
  const inTheWay = {
    head: [between('brain', 'brain', 0.083)],
    back: [between('brain', 'brain', 0.083), between('chest', 'neck', 0.105), between('hips', 'chest', 0.112), between('armL', 'armR', 0.06)],
    legs: [between('legL', 'kneeL', 0.078), between('legR', 'kneeR', 0.078), between('kneeL', 'footL', 0.058), between('kneeR', 'footR', 0.058)],
  };
  const overSkirt = model.chains.some(({ name: chain }) => chain.startsWith('skirt'));
  const overLegs = (radius: number): Drape => ({ middle: hips.object, legs: ['L', 'R'].map((side) => ['leg', 'knee', 'foot'].map((part) => model.bone(part + side).object)), radius });
  const cloths = SKIRTS.flatMap(([start, look]) => {
    const columns = model.chains.filter(({ name: chain }) => chain.startsWith(start)).map(({ bones }) => bones);
    return columns.length ? [new Cloth(columns, hips.object, ['L', 'R'].map((side) => ['leg', 'knee', 'foot'].map((part) => model.bone(part + side).object)), look)] : [];
  });
  const strands = new Strands();
  const onHair = {
    head: [between('brain', 'brain', 0.096)],
    back: [
      between('brain', 'brain', 0.096), ...inTheWay.back.slice(1),
      ...(model.has('packa0') ? [between('packa0', 'packb0', 0.052), between('packc0', 'packd0', 0.052)] : []),
      ...(model.has('bustL1') ? [between('bustL1', 'bustR1', 0.046)] : []),
      ...['L', 'R'].map((side) => between(`arm${side}`, `elbow${side}`, 0.056)),
    ],
  };
  for (const { name: chain, bones } of model.chains) {
    const hair = HAIR.find(([start]) => chain.startsWith(start));
    if (hair) {
      strands.add(chain.slice(0, -1), bones, hair[1], onHair[hair[2]]);
      continue;
    }
    if (SKIRTS.some(([start]) => chain.startsWith(start))) continue;
    const kind = SPRINGS.find(([start]) => chain.startsWith(start));
    if (!kind) throw new Error(`Nothing says how ${chain} swings`);
    springs.add(bones, kind[1], inTheWay[kind[2]], chain.startsWith('skirt') ? overLegs(0.07) : chain.startsWith('coat') && overSkirt ? overLegs(0.092) : undefined);
  }

  const flesh = new Flesh();
  for (const name_ of model.soft) {
    const look = SOFT.find(([start]) => name_.startsWith(start));
    if (look) flesh.add(model.bone(`${name_}0`).object, model.bone(`${name_}1`).object, look[1]);
  }
  const seats = ['L', 'R'].flatMap((side) => (model.soft.includes(`seat${side}`) ? [model.bone(`seat${side}1`).object] : []));
  const idle = new Idling(manner);
  const feet = new Feet();
  const hand = new THREE.Vector3();
  const grip = new THREE.Vector3(0, -0.09, 0.01);
  const target = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const air3 = new THREE.Vector3();
  const wind = new THREE.Vector3();
  /** How they stand, going over from one stance to the next. */
  const stand = { left: { ...STANCES[manner.stances[0]].left }, right: { ...STANCES[manner.stances[0]].right }, L: { hip: 0, behind: 0, front: 0 }, R: { hip: 0, behind: 0, front: 0 } };
  let pace = 0;
  let gait = 0;
  let air = 0;
  let sit = 0;
  let landing = 0;
  let push = 0;
  let look = 0;
  let gaze = 0;
  let hold = 0;
  let both = 0;
  let effort = 0;
  let low = 0;
  let standing = 1;
  let talk = 0;
  let wasAirborne = false;
  let before = 0;
  let blinkIn = 2;
  let glance = { x: 0, y: 0, in: 1 };
  const place = { x: 0, z: 0, facing: 0 };
  const body = standingPose();
  // From one leg to the other takes its time, goes past, and settles.
  const weight = new Loose(0.62, 0.62, STANCES[manner.stances[0]].weight);
  const faces = new Loose(0.8, 0.7, STANCES[manner.stances[0]].turn);
  const lean = new Loose(1.9, 0.6);
  // The chest over the hips, the head over the chest; and thrown by setting off, braking, landing.
  const chestTurn = new Loose(12, 0.9);
  const chestRoll = new Loose(12, 0.9);
  const thrown = new Loose(1.9, 0.36);
  const nods = new Loose(2.6, 0.42);
  const tilts = new Loose(2.2, 0.5);
  const eyes = new EyeLights();
  const pupil = new Loose(1.5, 0.45, 1);
  const sinks = new Loose(2.6, 0.5);
  /** Each part of an arm after the one above it: the hand last. */
  const loose = () => ({ fore: new Loose(4.2, 0.46), away: new Loose(3, 0.42, 0.04), turned: new Loose(3.6, 0.55, -0.3), elbow: new Loose(3.3, 0.42, 0.24), wrist: new Loose(2.8, 0.34) });
  const hangs = { L: loose(), R: loose() };
  let started = false;
  let begun: Act | undefined;

  /** An arm: forward (-) and back (+) at the shoulder, away from the body, turned in, bent at the elbow. */
  const arm = (side: 'L' | 'R', swing: number, away: number, turn: number, elbow: number, curl: number, wrist = 0, out = 0) => {
    const s = side === 'L' ? 1 : -1;
    pose(`arm${side}`, swing, turn * s, (away - ARMS_DOWN) * s, 'ZXY');
    pose(`elbow${side}`, -elbow, 0, 0);
    pose(`hand${side}`, -0.06 + wrist, 0, (out - 0.05) * s);
    // A hand at rest is bent more at its tips than at the knuckles.
    pose(`fingers${side}`, 0, 0, -curl * 0.75 * s);
    pose(`tips${side}`, 0, 0, -(curl * 1.0 + 0.12) * s);
    pose(`thumb${side}`, curl * 0.4, 0, -curl * 0.35 * s);
  };
  /** A point of a bone's own space, in the world. */
  const of = (out: THREE.Vector3, bone: THREE.Object3D, x: number, y: number, z: number) => out.set(x, y, z).applyMatrix4(bone.matrixWorld);

  return {
    root,
    hand,
    show: model.show,
    update(t, dt, { speed, turning, airborne, rising, look: wanted, sitting = false, punch = 0, wave = 0, holding, talking = false, act, stance: asked }) {
      const ease = (rate: number) => 1 - Math.exp(-rate * dt);
      // Put somewhere else: standing there, as if they always had.
      const moved = Math.hypot(root.position.x - place.x, root.position.z - place.z);
      if (!started || moved > 1.5) feet.reset();
      started = true;
      place.x = root.position.x;
      place.z = root.position.z;
      place.facing = root.rotation.y;

      pace += (speed - pace) * ease(22);
      air += (Number(airborne) - air) * ease(airborne ? 13 : 17);
      sit += (Number(sitting) - sit) * ease(6);
      hold += (Number(holding !== undefined) - hold) * ease(8);
      both += (Number(holding === 'arms') - both) * ease(8);
      talk += (Number(talking) - talk) * ease(10);
      if (wasAirborne && !airborne) {
        landing = 1;
        // It goes through all of them.
        nods.push(2.2);
        thrown.push(1.1);
        for (const side of ['L', 'R'] as const) {
          hangs[side].elbow.push(4);
          hangs[side].away.push(-1.5);
        }
      }
      wasAirborne = airborne;
      landing = Math.max(0, landing - dt * 2.9);
      const crouch = during(1 - landing, 0.22, 0.72) * (landing > 0 ? 1 : 0) * (1 - smoothstep(pace, 2, 7) * 0.6);
      // Picking up speed leans into it, braking leans back against it.
      const change = dt > 0 ? clamp((speed - before) / dt, -20, 20) : 0;
      before = speed;
      push += (change - push) * ease(7);

      const run = runningAt(gait);
      const sprint = sprintingAt(gait);
      effort += (sprint - effort) * ease(sprint > effort ? 0.3 : 0.16);

      // --- How they stand, and what they do with their hands. ---
      const busy = feet.going || air > 0.05 || sit > 0.05 || punch > 0 || wave > 0 || hold > 0.05 || talk > 0.3;
      if (act && act !== begun) idle.begin(act);
      begun = act;
      idle.step(dt, busy);
      if (asked) idle.stance = asked;
      const stance = STANCES[idle.stance];
      // Never quite still: a little more on this leg, a little less.
      weight.to(stance.weight + drift(t, 1) * 0.2, dt);
      faces.to(stance.turn + drift(t, 7) * 0.05, dt);
      // A foot's place changes at once: it takes a step there.
      Object.assign(stand.left, stance.left satisfies FootRest);
      Object.assign(stand.right, stance.right satisfies FootRest);
      for (const [side, rest] of [['L', stance.leftArm], ['R', stance.rightArm]] as const)
        for (const kind of ['hip', 'behind', 'front'] as const satisfies ArmRest[]) stand[side][kind] += (Number(rest === kind && !busy && !(idle.act && idle.act !== 'look' && idle.act !== 'heels' && idle.act !== 'sway')) - stand[side][kind]) * ease(3.4);

      // --- The feet. Braking, they land further out in front. ---
      feet.update(dt, airborne || sitting ? 0 : speed, place, stand, lerp(lerp(0.05, 0.006, manner.sway), lerp(0.014, 0.01, sprint), run), clamp(-push * 0.011, -0.03, 0.09) * (feet.going ? 1 : 0), change);
      standing += (Number(!feet.going) - standing) * ease(6);
      const still = standing * (1 - air) * (1 - sit);
      const go = (1 - standing) * (1 - air) * (1 - sit);
      // The body goes over from one gait to the next a little after the feet.
      gait += (pace - gait) * ease(speed < 0.4 ? 12 : 6.5);
      poseAt(feet.phase, gait, manner.sway, body);
      const toes_ = Math.max(0, idle.move('toes')) * still;
      const stretch = idle.move('hand', 'stretch') * still;
      const tidy = idle.move('hand', 'hair') * still;
      const cuff = idle.move('hand', 'cuff') * still;
      const breath = Math.sin(t * (1.55 + effort * 2.8)) * (0.55 + effort * 0.9);
      // The shoulders come up after the chest has filled.
      const breathLate = Math.sin(t * (1.55 + effort * 2.8) - 0.7) * (0.55 + effort * 0.9);
      thrown.to(clamp(push * 0.011, -0.11, 0.11), dt);

      // --- The hips: out over the foot that carries and up on its side, and never higher than the legs reach. ---
      const twist = body.turn * go + (faces.value * 0.55 + idle.move('turn') * 0.3) * still;
      const roll = body.roll * go + (weight.value * 0.16 + idle.move('side') * 3) * still;
      const forward = go * lerp(-0.045, lerp(0.2, 0.42, sprint), run) + thrown.value + crouch * 0.3 + air * 0.05;
      // Going over from one leg to the other they sink a little between.
      const between_ = sinks.to(Math.min(0.03, Math.abs(weight.speed) * 0.012) * still, dt);
      const bob = body.y * go + breath * 0.0015 * still - between_ - idle.move('dip') * still;
      const x = body.x * go + (weight.value * 0.056 + idle.move('side')) * still;
      const z = go * lerp(0.01, 0.025, run) - crouch * 0.035 + (drift(t, 3) * 0.006 - idle.move('bend') * 0.08) * still;
      // As high as the leg that carries lets them, walking: it is straight as they pass over it.
      let fits = -1;
      for (const [foot, s] of [[feet.left, 1], [feet.right, -1]] as const) {
        // Walking, the leg that comes through counts too: they settle onto it as it lands, and don't drop.
        if ((!foot.planted && run > 0.3) || air > 0.5 || sit > 0.5) continue;
        const aside = hipSocket.x * s + x - foot.at.x;
        const ahead = hipSocket.z + hips.place.z + z - (foot.at.z + ankle.z);
        const up = Math.sqrt(Math.max(0.2, (legs.L.length * 0.992) ** 2 - aside * aside - ahead * ahead));
        fits = Math.max(fits, hips.place.y + bob + hipSocket.y + Math.sin(roll) * hipSocket.x * s - (ankle.y + foot.at.y + up));
      }
      low += (Math.max(Math.min(fits, LOWEST), go * lerp(-0.012, lerp(0.045, 0.06, sprint), run)) - low) * ease(fits > low ? 24 : lerp(9, 15, go * (1 - run)));
      hips.object.position.set(hips.place.x + x, hips.place.y - low + bob - crouch * 0.2 - air * 0.02 + toes_ * 0.05, hips.place.z + z);
      // Standing easy: the small of the back hollow, the chest over it, nothing held in.
      const easy = still * 0.075;
      pose('hips', forward * 0.6 + body.tip * go + easy - sit * 0.14, twist, roll);

      // --- The legs. ---
      for (const [side, s, foot] of [['L', 1, feet.left], ['R', -1, feet.right]] as const) {
        target.set(foot.at.x, ankle.y + foot.at.y + toes_ * 0.06, ankle.z + foot.at.z);
        let pitch = foot.pitch + toes_ * 0.52;
        let toe = foot.toe + toes_ * 0.48;
        let toes = foot.turn;
        if (air > 0.001) {
          // Up: one knee high, the other leg trailing. Down: both reaching for the ground.
          const up = smoothstep(rising, -3, 4);
          const lead = s === 1;
          target.lerp(air3.set(ankle.x * 0.85 * s, ankle.y + lerp(lead ? 0.12 : 0.05, lead ? 0.4 : 0.18, up), ankle.z + lerp(lead ? 0.17 : -0.1, lead ? 0.08 : -0.4, up)), air);
          pitch = lerp(pitch, lerp(0.28, lead ? 0.45 : 1.05, up), air);
          toe = lerp(toe, 0, air);
          toes = lerp(toes, 0.05 * s, air);
        }
        if (sit > 0.001) {
          // Knees together, the feet a little to one side.
          target.lerp(air3.set(0.052 * s + 0.045, ankle.y + sit * SEAT_DROP, ankle.z + 0.38 + (s === 1 ? 0.05 : -0.03)), sit);
          pitch *= 1 - sit;
          toe *= 1 - sit;
          toes = lerp(toes, 0.02 * s + 0.1, sit);
        }
        // The knee goes over the toes; running, straight ahead.
        legs[side].reach(target, lerp(toes * lerp(0.8, 0.3, go * run) - 0.02 * s * go, -0.12 * s - 0.05, sit), toes, pitch, toe);
      }

      // --- The trunk: the chest is where it should be over the ground, whatever the hips do under it. ---
      const jab = Math.sin(Math.min(1, punch) * Math.PI);
      const turnOver = chestTurn.to(body.chestTurn * go + (faces.value * 0.15 + idle.move('turn') + drift(t, 12) * 0.012) * still - twist, dt);
      const rollOver = chestRoll.to(body.chestRoll * go - (weight.value * 0.085 + idle.move('lean')) * still - roll, dt);
      const bend = idle.move('bend') * still;
      // Bent where she is narrow, and less in the ribs.
      pose('spine', forward * 0.25 - body.tip * go * 0.85 - easy * 1.5 + thrown.value * 0.3 + sit * 0.1 - breath * 0.004 + bend * 0.45, turnOver * 0.5 + jab * 0.25, rollOver * 0.6 + drift(t, 4) * 0.01 * still);
      pose('chest', forward * 0.15 + easy * 0.35 + breath * 0.02 + sit * 0.05 + bend * 0.55 + thrown.value * 0.35 - stand.L.behind * 0.05, turnOver * 0.5 + jab * 0.4, rollOver * 0.4 + drift(t, 5) * 0.01 * still);
      // And over where they go, not over the hips: bent at the waist, and brought back there.
      const waist = x - Math.sin(roll) * spine.place.y - Math.sin(roll + rollOver * 0.6) * model.bone('chest').place.y;
      spine.object.position.set(spine.place.x - waist * 0.88 * go, spine.place.y, spine.place.z);
      const chestFaces = twist + turnOver;
      const chestLeans = roll + rollOver;
      const shrug = idle.move('shrug') * still;
      for (const [side, s, swung] of [['L', 1, body.left], ['R', -1, body.right]] as const) {
        // A shoulder goes a little along with its arm, and no further.
        pose(`shoulder${side}`, 0, swung.fore * go * lerp(0.05, lerp(0.03, 0.07, sprint), run) * s, s * (SHOULDERS_DOWN * (1 - Math.max(stretch, air)) + breathLate * 0.022 + air * 0.1 + shrug + crouch * 0.05 - stand[side].hip * 0.03 + (side === 'R' ? tidy * 0.12 : 0)));
      }

      // --- The arms: loose from the shoulder; each with the other leg. ---
      for (const [side, s, swung] of [['L', 1, body.left], ['R', -1, body.right]] as const) {
        const right = side === 'R';
        const hang = hangs[side];
        // They hang straight down from shoulders that lean, and stay behind as she sets off.
        const lag = clamp(push * 0.022, -0.22, 0.22);
        let fore = hang.fore.to(swung.fore * go + lag + (0.05 + drift(t, 6 + s) * 0.03 - bend * 0.8) * still, dt);
        let away = hang.away.to(lerp((model.soft.length ? 0.2 : 0.15) + breathLate * 0.014 + drift(t, 13 + s) * 0.01, swung.away, go) - chestLeans * s * 0.9 + Math.min(0.12, Math.abs(turning) * 0.012) + air * 0.55, dt);
        let turned = hang.turned.to(lerp(-0.3 + drift(t, 15 + s) * 0.05, swung.turned, go), dt);
        let elbow = hang.elbow.to(lerp(0.3 + drift(t, 17 + s) * 0.03, swung.elbow, go) + Math.abs(lag) * 0.5 + air * 0.45 + crouch * 0.25, dt);
        let curl = lerp(0.34 + drift(t, 8 + s) * 0.07, lerp(0.28, lerp(0.3, 0.75, sprint), run), go) - air * 0.1;
        let wrist = hang.wrist.to(swung.wrist * go - hang.fore.speed * 0.02, dt);
        fore = lerp(fore, -0.18 + (s === 1 ? -0.2 : 0.24), air);
        fore = lerp(fore, -0.36, sit);
        elbow = lerp(elbow, 0.86, sit);
        turned = lerp(turned, -0.62, sit);
        away = lerp(away, 0.16, sit);
        if (right) {
          // Something held is held up before them.
          fore = lerp(fore, -0.32 + fore * 0.3, hold);
          elbow = lerp(elbow, 1.2, hold);
          curl = lerp(curl, 0.85, hold);
          const up = during(wave, 0.22, 0.24);
          fore = lerp(fore, -0.22, up);
          away = lerp(away, 1.2, up);
          // The forearm up, and to and fro.
          turned = lerp(turned, 1.75, up);
          elbow = lerp(elbow, 1.8 + Math.sin(t * 9.5) * 0.26, up);
          curl = lerp(curl, 0.08, up);
          wrist += Math.sin(t * 9.5 - 0.9) * 0.16 * up;
          fore = lerp(fore, -1.6, jab);
          elbow = lerp(elbow, 0.06, jab);
          curl = lerp(curl, 1.3, Math.min(1, jab * 3));
        } else {
          fore = lerp(fore, -0.32 + fore * 0.3, both);
          elbow = lerp(elbow, 1.2, both);
          // The guard stays up while the other hits.
          fore = lerp(fore, -0.7, jab);
          elbow = lerp(elbow, 2.0, jab);
          curl = lerp(curl, 1.2, jab);
        }
        curl = lerp(curl, 0.12, Math.max(stretch * 0.6, right ? tidy : 0));
        curl = lerp(curl, 0.5, stand[side].hip);
        arm(side, fore, away, turned, elbow, curl, wrist, swung.hand * go * (1 - air) * (1 - (right ? Math.max(hold, wave > 0 ? 1 : 0, jab) : Math.max(both, jab))) + 0.12 * still * (1 - sit));
      }

      // --- The head and the face: the eyes go first, the head after them, and it stays level over the run. ---
      glance.in -= dt;
      if (glance.in < 0) {
        // Mostly ahead; now and then at something, with the lids.
        const away = Math.random() < 0.45;
        glance = { x: away ? (Math.random() - 0.5) * 1.1 : (Math.random() - 0.5) * 0.2, y: away ? (Math.random() - 0.6) * 0.5 : 0, in: 0.6 + Math.random() * (away ? 1.4 : 3) };
        if (away && Math.random() < 0.35) blinkIn = Math.min(blinkIn, 0);
      }
      const to = clamp(wanted, -1.15, 1.15);
      const glances = (drift(t, 9) * 0.09 + glance.x * 0.16) * still * (Math.abs(to) < 0.3 ? 1 : 0.3);
      // Into a turn the head goes first.
      const facing = to * (1 - go * run * 0.55) + glances + clamp(turning * 0.06, -0.4, 0.4) * go;
      look += (facing - look) * ease(5.5);
      const about = idle.move('look') * still;
      gaze += (clamp((facing - look) * 1.5 + glance.x * still * 0.8 + about * 0.9, -1, 1) - gaze) * ease(16);
      const nod = nods.to(idle.move('nod') * still + body.nod * go + thrown.value * 0.5 + crouch * 0.1 - breath * 0.01 + drift(t, 10) * 0.03 * still - glance.y * 0.08 * still + sit * 0.05, dt);
      const tilt = tilts.to((drift(t, 11) * 0.045 + weight.value * 0.07 - idle.move('tilt')) * still - look * 0.06 - clamp(turning * 0.012, -0.07, 0.07) * go, dt);
      const level = -forward - thrown.value * 0.65;
      pose('neck', level * 0.5 - bend * 0.3 - 0.02 + nod * 0.35, (look + about - chestFaces) * 0.42, (tilt - chestLeans) * 0.45);
      pose('head', level * 0.5 - bend * 0.3 + nod * 0.65, (look + about - chestFaces) * 0.58, (tilt - chestLeans) * 0.55);

      // --- Hands that touch something: brought exactly there. ---
      leaning.rotation.z = lean.to(clamp(-turning * 0.022, -0.17, 0.17) * go * (0.3 + run * 0.7), dt);
      const reaches = Math.max(stretch, tidy, cuff, both, ...(['L', 'R'] as const).map((side) => Math.max(stand[side].hip, stand[side].behind, stand[side].front)));
      if (reaches > 0.002) {
        root.updateMatrixWorld(true);
        for (const [side, s] of [['L', 1], ['R', -1]] as const) {
          const { hip, behind, front } = stand[side];
          arms[side].reach(of(target, hips.object, 0.172 * s, 0.085, 0.03), of(pole, chest, 0.62 * s, -0.1, -0.3), hip);
          arms[side].reach(of(target, hips.object, 0.045 * s, 0.035, -0.215), of(pole, chest, 0.5 * s, -0.1, -0.5), behind);
          arms[side].reach(of(target, hips.object, 0.055 * s, 0.02, 0.185 + (s === 1 ? 0.012 : -0.01)), of(pole, chest, 0.5 * s, -0.3, -0.25), front);
          // Overhead, the hands together, a little before the crown; the elbows wide, beside the head and never before it.
          arms[side].reach(of(target, chest, 0.045 * s, 0.665 + stretch * 0.03, 0.03), of(pole, chest, 0.8 * s, 0.45, -0.12), stretch);
        }
        // Fingers through the hair at the temple, and back behind the ear.
        const behindEar = smoothstep(idle.at, 0.3, 0.64);
        if (tidy > 0) arms.R.reach(of(target, head, lerp(-0.138, -0.142, behindEar), lerp(0.03, -0.028, behindEar), lerp(0.12, 0.028, behindEar)), of(pole, chest, -0.42, -0.6, 0.75), tidy);
        if (cuff > 0) {
          arms.L.reach(of(target, chest, 0.05, -0.13, 0.25), of(pole, chest, 0.6, -0.4, 0), cuff);
          root.updateMatrixWorld(true);
          arms.R.reach(of(target, model.bone('elbowL').object, -0.075, -0.205 + Math.sin(idle.at * 22) * 0.012, 0.055), of(pole, chest, -0.6, -0.45, 0), cuff);
        }
      }

      blinkIn -= dt;
      // Now and then twice.
      if (blinkIn < -0.17) blinkIn = Math.random() < 0.16 ? 0.1 : 2 + Math.random() * 3.6;
      const lids = blinkIn < 0 ? Math.sin((-blinkIn / 0.17) * Math.PI) : 0;
      const greets = during(wave, 0.15, 0.25);
      root.updateMatrixWorld(true);
      const gazeY = clamp(glance.y * still - cuff * 0.9 - tidy * 0.3, -1, 1);
      eyes.update(t, dt, head, gaze, gazeY, lids > 0);
      model.express({
        blink: clamp(Math.max(lids * 1.2, stretch * 1.1 - 0.1, sprint * 0.1 + jab * 0.2), 0, 1),
        smile: clamp(still * manner.smile + greets + sit * 0.4 - jab - sprint * 0.5, 0, 1),
        open: clamp(smoothstep(effort, 0.5, 0.95) * 0.6 + air * smoothstep(rising, 1.5, 4.5) * 0.7 + greets * 0.75 + jab * 0.8 + talk * (0.35 + 0.5 * Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3))), 0, 1) * (1 - stretch),
        brows: greets * 0.7 + air * 0.4 - jab * 0.9 - sprint * 0.3 + glance.y * still * 0.25,
        gazeX: gaze,
        gazeY,
        shine: eyes.shine,
        glints: eyes.glints,
        wobble: eyes.wobble,
        // Wide for who she greets, small when something startles or takes all her effort.
        pupil: pupil.to(1 + greets * 0.22 + still * manner.smile * 0.06 - air * 0.14 - jab * 0.2 - sprint * 0.08 + Math.sin(t * 0.9) * 0.02, dt),
      });

      // --- What hangs on them, and where the hand is. ---
      root.updateMatrixWorld(true);
      wind.set(Math.sin(t * 0.7) * 0.32 + Math.sin(t * 2.3) * 0.16, 0, Math.cos(t * 0.5) * 0.28 + Math.sin(t * 1.9) * 0.16);
      // On a seat a coat lies on it; a skirt falls over the knees.
      flesh.update(dt);
      if (model.soft.length) root.updateMatrixWorld(true);
      for (const cloth of cloths) cloth.update(dt, root, wind, root.position.y + sit * SEAT_DROP + 0.02, sit, root.position.y + sit * SEAT_DROP + SEAT_TOP, seats);
      if (strands.size) strands.update(dt, root, wind, root.position.y + (sit > 0.5 ? SEAT_DROP + SEAT_TOP : 0.02));
      springs.update(dt, root, wind, root.position.y + sit * SEAT_DROP + 0.02, root.position.y + (sit > 0.5 ? 0.8 : 0.02), sit);
      hand.copy(grip).applyMatrix4(model.bone('handR').object.matrixWorld);
    },
  };
}
