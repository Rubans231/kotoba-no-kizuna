import { describe, expect, it } from 'vitest';
import { COMPANIONS } from '../data/companions';
import { CHIBI_NEGATIVE, CHIBI_SIZE, CHIBI_TAGS, chibiKey, chibiPrompt, featuredFive, poseToShow, walkPose } from './chibi';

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

  it('asks for one figure, with one head, and keeps her look', () => {
    const prompt = chibiPrompt('long hair, dark blue hair, glasses, sage-green cardigan, holding book, dramatic pose, upper body, 1girl, solo', 'idle');
    expect(prompt.startsWith('1girl, solo, one head')).toBe(true);
    expect(prompt).toContain('dark blue hair');
    expect(prompt).toContain('sage-green cardigan');
    expect(prompt).toContain('full body');
    expect(prompt).toContain(CHIBI_TAGS.idle);
    // Read as two heads by the text encoder.
    expect(prompt).not.toMatch(/\d\s*heads/);
    // Framing, poses and props of her portrait would fight the chibi's.
    for (const gone of ['holding book', 'dramatic pose', 'upper body']) expect(prompt).not.toContain(gone);
    expect(prompt.match(/1girl/g)).toHaveLength(1);
    expect(prompt.match(/\bsolo\b/g)).toHaveLength(1);
  });

  it('turns away second heads and second figures', () => {
    for (const tag of ['two heads', 'multiple heads', 'extra head', 'duplicate', 'conjoined', '2girls', '2boys', 'multiple views']) {
      expect(CHIBI_NEGATIVE.split(', ')).toContain(tag);
    }
  });

  it('draws on a canvas taller than wide, too narrow for two', () => {
    expect(CHIBI_SIZE.height).toBeGreaterThan(CHIBI_SIZE.width);
    expect(CHIBI_SIZE.width % 64).toBe(0);
    expect(CHIBI_SIZE.height % 64).toBe(0);
  });

  it('keys by character and pose', () => {
    expect(chibiKey('yui_kanji', 'jump')).toBe('chibi:yui_kanji:jump');
  });
});
