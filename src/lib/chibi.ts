import { COMPANIONS } from '../data/companions';
import type { CompanionPersona } from '../core/types/companion';
import { seeded } from './shop';
import { monthOf } from './shop';

/**
 * The pawn of the Standard Summon is the featured five-star, drawn as a chibi:
 * a few poses made in the background (src/lib/generation/chibiFrames.ts), moved
 * between by code. Until they are drawn, her face stands in.
 */
export type ChibiPose = 'idle' | 'walkA' | 'walkB' | 'jump' | 'cheer' | 'dizzy';
export const CHIBI_POSES: readonly ChibiPose[] = ['idle', 'walkA', 'walkB', 'jump', 'cheer', 'dizzy'];

/** What each pose is, as tags for the image model. */
export const CHIBI_TAGS: Record<ChibiPose, string> = {
  idle: 'standing, looking at viewer, smile, hands behind back',
  walkA: 'walking, left foot forward, arms swinging, happy',
  walkB: 'walking, right foot forward, arms swinging, happy',
  jump: 'jumping, mid-air, arms up, open mouth, excited',
  cheer: 'victory pose, arms raised, closed eyes, big smile, sparkles',
  dizzy: 'spiral eyes, dizzy, sitting on the ground, tears',
};

export const chibiKey = (characterId: string, pose: ChibiPose) => `chibi:${characterId}:${pose}`;
export const chibiRefKey = (characterId: string) => `chibi:${characterId}:ref`;

/** The five-star the board features in a month (YYYY-MM): the same all month. */
export function featuredFive(month: string, roster: Record<string, CompanionPersona> = COMPANIONS): CompanionPersona {
  const fives = Object.values(roster).filter((p) => p.rarity === 5).sort((a, b) => a.characterId.localeCompare(b.characterId));
  const list = fives.length ? fives : Object.values(roster);
  return list[Math.floor(seeded(`featured:${month}`)() * list.length)];
}

export const featuredNow = (day: string): CompanionPersona => featuredFive(monthOf(day));

/** The pose for step `step` of a walk (0 is the first step): the feet alternate. */
export const walkPose = (step: number): ChibiPose => (step % 2 === 0 ? 'walkA' : 'walkB');

/** The pose to show now, if drawn; else the nearest that is: a walk step with only one foot drawn, and so on. */
export function poseToShow(pose: ChibiPose, drawn: (p: ChibiPose) => boolean): ChibiPose | null {
  const fallbacks: Record<ChibiPose, ChibiPose[]> = {
    idle: [],
    walkA: ['walkB', 'idle'],
    walkB: ['walkA', 'idle'],
    jump: ['cheer', 'idle'],
    cheer: ['jump', 'idle'],
    dizzy: ['idle'],
  };
  return [pose, ...fallbacks[pose]].find(drawn) ?? null;
}
