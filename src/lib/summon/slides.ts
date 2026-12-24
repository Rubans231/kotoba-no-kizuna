import { BOARD_SIZE } from '../board';

/**
 * What a summon shows before the result: a slideshow for now, one slide after
 * another, each with its sound. The three kinds fit the three banners:
 * a board game (standard), a roulette (random) and red light, green light
 * (seasonal). Then the reveal, which depends on the rarity.
 */
export type SummonKind = 'board' | 'roulette' | 'lights' | 'reveal';
export type SfxName = 'dice' | 'step' | 'land' | 'spin' | 'click' | 'pop' | 'miss' | 'green' | 'red' | 'whistle' | 'caught' | 'whoosh' | 'reveal3' | 'reveal4' | 'reveal5' | 'win' | 'reel';

/**
 * What came out: a companion's rarity for the big reveal; null for anything
 * else, which is shown as a card with `glyph` and `message`, or, with no
 * message, as nothing (a miss on the roulette).
 */
export type SummonOutcome = { rarity: 3 | 4 | 5 | null; glyph?: string; message?: string };

/** Where the token goes on the board. */
export interface BoardMove {
  from: number;
  die: number;
  to: number;
}

export const DIE_FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export interface Slide {
  id: string;
  /** What to draw large. */
  glyph: string;
  caption: string;
  ms: number;
  sfx?: SfxName;
  /** How far along the board or the track the player is, 0 to 1. */
  progress?: number;
  /** Red light, green light. */
  light?: 'green' | 'red';
  /** Red light, green light, lost: seen moving, swallowed by the ground, back at the start. */
  fail?: 'caught' | 'portal' | 'back';
  /** The chamber of the roulette: which of the six is up. */
  chamber?: number;
  /** The tile the token is on, for the board. */
  tile?: number;
}

export function slidesFor(kind: SummonKind, { rarity, glyph }: SummonOutcome, move?: BoardMove): Slide[] {
  // Only what came out: the page showed the way to it.
  if (kind === 'reveal') return [];
  if (kind === 'board') {
    const { from, die, to } = move ?? { from: 0, die: 1, to: 1 };
    const steps = Array.from({ length: die }, (_, k): Slide => ({ id: `step${k}`, glyph: '👣', caption: 'Moving along the board...', ms: 330, sfx: 'step', tile: (from + k + 1) % BOARD_SIZE }));
    return [
      { id: 'roll', glyph: '🎲', caption: 'Rolling the dice...', ms: 1000, sfx: 'dice', tile: from },
      { id: 'die', glyph: DIE_FACES[die - 1] ?? '🎲', caption: `A ${die}!`, ms: 700, tile: from },
      ...steps,
      { id: 'land', glyph: glyph ?? '📍', caption: 'It lands on...', ms: 900, sfx: 'land', tile: to },
    ];
  }
  if (kind === 'lights') {
    return [
      { id: 'line', glyph: '🧍', caption: 'Wait at the line...', ms: 800, sfx: 'whistle', progress: 0, light: 'red' },
      { id: 'go1', glyph: '🟢', caption: 'Green light!', ms: 800, sfx: 'green', progress: 0.3, light: 'green' },
      { id: 'stop1', glyph: '🔴', caption: 'Red light. Freeze!', ms: 800, sfx: 'red', progress: 0.3, light: 'red' },
      { id: 'go2', glyph: '🟢', caption: 'Green light!', ms: 800, sfx: 'green', progress: 0.65, light: 'green' },
      { id: 'stop2', glyph: '🔴', caption: 'Red light. Hold still...', ms: 900, sfx: 'red', progress: 0.65, light: 'red' },
      // Nothing but an item: you stumble on red, and it sees you.
      ...(rarity === null
        ? ([
            { id: 'go3', glyph: '🟢', caption: 'Green light! Run!', ms: 650, sfx: 'green', progress: 0.85, light: 'green' },
            { id: 'caught', glyph: '🚨', caption: 'Red light... you moved!', ms: 1400, sfx: 'caught', progress: 0.9, light: 'red', fail: 'caught' },
            { id: 'portal', glyph: '🌀', caption: 'The ground opens under your feet!', ms: 1500, sfx: 'whoosh', progress: 0.9, light: 'red', fail: 'portal' },
            { id: 'back', glyph: '😵', caption: 'Back at the start line...', ms: 1300, sfx: 'miss', progress: 0, light: 'red', fail: 'back' },
          ] satisfies Slide[])
        : [{ id: 'go3', glyph: '🟢', caption: 'Green light! Run!', ms: 800, sfx: 'whoosh', progress: 1, light: 'green' } satisfies Slide]),
    ];
  }
  const hit = rarity !== null;
  return [
    { id: 'load', glyph: '🔫', caption: 'One chamber is loaded...', ms: 900, sfx: 'click', chamber: 0 },
    { id: 'spin', glyph: '🌀', caption: 'Spinning...', ms: 1500, sfx: 'spin', chamber: 3 },
    { id: 'aim', glyph: '😰', caption: 'Pull the trigger...', ms: 1000, sfx: 'click', chamber: 5 },
    hit
      ? { id: 'shot', glyph: '💥', caption: 'Bang!', ms: 800, sfx: 'pop', chamber: 5 }
      : { id: 'empty', glyph: '💨', caption: 'Click. Empty.', ms: 900, sfx: 'miss', chamber: 5 },
  ];
}

/** What the reveal of a rarity looks like and sounds like. */
export interface RarityEffect {
  label: string;
  color: string;
  sfx: SfxName;
  /** How long it stays, ms. */
  ms: number;
  rays: boolean;
  flash: boolean;
  shake: boolean;
  /** Confetti pieces. */
  particles: number;
}

export const RARITY_EFFECTS: Record<3 | 4 | 5, RarityEffect> = {
  3: { label: '★★★', color: '#8ab4f8', sfx: 'reveal3', ms: 1600, rays: false, flash: false, shake: false, particles: 12 },
  4: { label: '★★★★', color: '#d19cff', sfx: 'reveal4', ms: 2400, rays: true, flash: false, shake: false, particles: 36 },
  5: { label: '★★★★★', color: '#ffd166', sfx: 'reveal5', ms: 3600, rays: true, flash: true, shake: true, particles: 90 },
};

/** The sum of the slides' time, ms. */
export const duration = (slides: Slide[]) => slides.reduce((sum, slide) => sum + slide.ms, 0);

/** Confetti pieces, the same every time for the same count: where, how fast, which colour. */
export function confetti(count: number): { left: number; delay: number; seconds: number; hue: number; size: number }[] {
  let seed = 12345;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  return Array.from({ length: count }, () => ({ left: next() * 100, delay: next() * 0.8, seconds: 1.6 + next() * 1.8, hue: Math.floor(next() * 360), size: 6 + Math.floor(next() * 8) }));
}

/** The best of a batch, for the animation: nothing below three-star is shown as one. */
export function bestRarity(rarities: number[]): 3 | 4 | 5 {
  return Math.min(5, Math.max(3, ...rarities)) as 3 | 4 | 5;
}
