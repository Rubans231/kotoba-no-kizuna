import { describe, expect, it } from 'vitest';
import { COMPANIONS } from '../data/companions';
import { chibiKey, featuredFive, poseToShow, walkPose } from './chibi';

describe('the chibi pawn', () => {
  it('features a five-star, the same all month', () => {
    const a = featuredFive('2026-12');
    expect(a.rarity).toBe(5);
    expect(featuredFive('2026-12').characterId).toBe(a.characterId);
    expect(COMPANIONS[a.characterId]).toBeDefined();
  });

  it('alternates its feet', () => {
    expect([0, 1, 2, 3].map(walkPose)).toEqual(['walkA', 'walkB', 'walkA', 'walkB']);
  });

  it('shows the nearest pose that is drawn, or none', () => {
    expect(poseToShow('walkA', (p) => p === 'walkA')).toBe('walkA');
    expect(poseToShow('walkA', (p) => p === 'walkB')).toBe('walkB');
    expect(poseToShow('dizzy', (p) => p === 'idle')).toBe('idle');
    expect(poseToShow('jump', () => false)).toBeNull();
  });

  it('keys by character and pose', () => {
    expect(chibiKey('yui_kanji', 'jump')).toBe('chibi:yui_kanji:jump');
  });
});
