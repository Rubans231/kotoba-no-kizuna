import { describe, expect, it } from 'vitest';
import { ANGLES, EMOTIONS, referenceStrengthFor, viewOf, withAngle, GENERIC_POSES, missingEmotions, parsePoses, posesPrompt } from './emotionSet';
import type { TrainingImage } from '../core/types/studio';

describe('the emotion set', () => {
  it('has every face but the neutral one, which is her design', () => {
    expect(EMOTIONS).toEqual(['happy', 'sad', 'surprised', 'thinking', 'embarrassed', 'annoyed']);
  });

  it('has a different pose for each, so that the faces do not share one', () => {
    expect(new Set(Object.values(GENERIC_POSES)).size).toBe(Object.values(GENERIC_POSES).length);
  });

  it('knows which are still to draw', () => {
    const drawn = [{ path: 'a', framing: 'upper_body', expression: 'happy' }, { path: 'b', framing: 'upper_body', expression: 'sad' }] as TrainingImage[];
    expect(missingEmotions(drawn)).toEqual(['surprised', 'thinking', 'embarrassed', 'annoyed']);
    expect(missingEmotions([])).toHaveLength(6);
  });

  it('takes the model\'s poses and fills in what it left out', () => {
    const poses = parsePoses('```json\n{"embarrassed": "the book slipping from her hand, looking away", "happy": 5}\n```');
    expect(poses.embarrassed).toBe('the book slipping from her hand, looking away');
    expect(poses.happy).toBe(GENERIC_POSES.happy);
    expect(parsePoses('not json at all').sad).toBe(GENERIC_POSES.sad);
  });

  it('asks for her own look and every emotion', () => {
    const prompt = posesPrompt('Aoi', 'long blue hair, holding a book', 'Calm.');
    expect(prompt).toContain('Aoi');
    expect(prompt).toContain('holding a book');
    for (const emotion of EMOTIONS) expect(prompt).toContain(`"${emotion}"`);
  });

  it('turns the camera: not every emotion faces the viewer', () => {
    const views = new Set(EMOTIONS.map((e) => viewOf(withAngle(e, GENERIC_POSES[e]))));
    expect(views.size).toBeGreaterThanOrEqual(3);
    expect(viewOf(ANGLES.embarrassed)).toBe('back');
  });

  it('keeps an angle the model chose', () => {
    expect(withAngle('sad', 'from behind, head bowed')).toBe('from behind, head bowed');
    expect(withAngle('sad', 'head bowed')).toContain(ANGLES.sad);
  });

  it('weakens the reference as the camera turns away', () => {
    expect(referenceStrengthFor('front view')).toBeGreaterThan(referenceStrengthFor('side view'));
    expect(referenceStrengthFor('side view')).toBeGreaterThan(referenceStrengthFor('from behind'));
  });
});
