import type { Expression } from '../core/types/expression';

/*
 * How a character moves, in code, on top of her frames: a body pose for each
 * expression (src/features/chat/components/characterMotion.css), a mouth that
 * follows the voice in three shapes, small glances while idle.
 */

export type MouthShape = 'closed' | 'half' | 'open';
export type BodyPose = 'idle' | 'perk' | 'slump' | 'recoil' | 'lean' | 'shy' | 'huff';

export const BODY_POSE: Record<Expression, BodyPose> = {
  neutral: 'idle',
  happy: 'perk',
  sad: 'slump',
  surprised: 'recoil',
  thinking: 'lean',
  embarrassed: 'shy',
  annoyed: 'huff',
};

/** Voice levels (src/store/slices/createVoiceSlice.ts): speech is about 0.05 to 0.2. */
const HALF_LEVEL = 0.03;
const OPEN_LEVEL = 0.09;

export function mouthForLevel(level: number): MouthShape {
  return level >= OPEN_LEVEL ? 'open' : level >= HALF_LEVEL ? 'half' : 'closed';
}

/** A reply without a voice: the mouth runs through these, as speech does. */
export const FLAP: readonly MouthShape[] = ['half', 'open', 'half', 'open', 'closed', 'half', 'open', 'half'];

/** The frame to show: what she has, in order of how close it is to what is wanted. */
export function mouthFallbacks(shape: MouthShape): MouthShape[] {
  return shape === 'open' ? ['open', 'half', 'closed'] : shape === 'half' ? ['half', 'closed'] : ['closed'];
}

/** How strongly the body moves, 0 to 1, for the CSS variable `--amp`. */
export function amplitude(motion: 'full' | 'subtle' | 'off'): number {
  return motion === 'full' ? 1 : motion === 'subtle' ? 0.45 : 0;
}

/** Seconds until the next glance while idle. */
export function nextGlanceMs(random: number = Math.random()): number {
  return 3500 + random * 6000;
}

/** How long a level is kept, for reading it a little late. */
const KEEP_MS = 1000;
/** Time constants of the follower: the mouth opens fast and closes slower, as lips do. */
const ATTACK_MS = 25;
const RELEASE_MS = 80;
/** A shape is kept at least this long, so the mouth does not flutter. */
const HOLD_MS = 70;
/** A shape is left only when the level is this much below the one that entered it. */
const HYSTERESIS = 0.7;

/**
 * Turns the stream of voice levels into mouth shapes: read `lagMs` late (the
 * level is measured before the sound is heard), smoothed, with hysteresis and
 * a minimum time per shape.
 */
export class LipTracker {
  private samples: { t: number; level: number }[] = [];
  private smooth = 0;
  private shape: MouthShape = 'closed';
  private changedAt = 0;
  private last: number | null = null;

  push(t: number, level: number): void {
    this.samples.push({ t, level });
    const old = this.samples.findIndex((s) => s.t >= t - KEEP_MS);
    if (old > 1) this.samples.splice(0, old - 1);
  }

  /** The level that was current at `t`: the latest sample not after it. */
  private levelAt(t: number): number {
    let level = 0;
    for (const sample of this.samples) {
      if (sample.t > t) break;
      level = sample.level;
    }
    return level;
  }

  at(now: number, lagMs: number): MouthShape {
    const raw = this.levelAt(now - lagMs);
    const dt = this.last === null ? 16 : Math.max(0, now - this.last);
    this.last = now;
    const tau = raw > this.smooth ? ATTACK_MS : RELEASE_MS;
    this.smooth += (raw - this.smooth) * (1 - Math.exp(-dt / tau));

    const wanted = mouthForLevel(this.smooth);
    const rank = { closed: 0, half: 1, open: 2 } as const;
    if (rank[wanted] > rank[this.shape]) this.change(wanted, now);
    else if (rank[wanted] < rank[this.shape]) {
      // Down only when clearly below the level the current shape begins at.
      const begins = this.shape === 'open' ? OPEN_LEVEL : HALF_LEVEL;
      if (this.smooth < begins * HYSTERESIS) this.change(wanted, now);
    }
    return this.shape;
  }

  private change(shape: MouthShape, now: number): void {
    if (now - this.changedAt < HOLD_MS) return;
    this.shape = shape;
    this.changedAt = now;
  }

  reset(): void {
    this.samples = [];
    this.smooth = 0;
    this.shape = 'closed';
    this.changedAt = 0;
    this.last = null;
  }
}
