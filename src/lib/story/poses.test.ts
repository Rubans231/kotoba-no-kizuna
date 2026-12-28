import { describe, expect, it } from 'vitest';
import { EXPRESSIONS } from '../../core/types/expression';
import { frameFor } from '../generation/expressionFrames';
import { STORY_POSES, moodsIn, readStoryPoses } from './poses';

describe('how they stand in stories', () => {
  it('takes the poses written for them, but none that turns them away or sits them down', () => {
    const poses = readStoryPoses('{"happy": "spinning her pen, other hand in the pocket.", "sad": "sitting on the floor, hugging knees", "annoyed": "from behind, arms crossed", "thinking": 3}');
    expect(poses.happy).toBe('spinning her pen, other hand in the pocket');
    for (const mood of ['sad', 'annoyed', 'thinking'] as const) expect(poses[mood]).toBe(STORY_POSES[mood]);
    expect(readStoryPoses('I cannot do that')).toEqual(STORY_POSES);
    expect(Object.keys(poses).sort()).toEqual([...EXPRESSIONS].sort());
  });

  it('needs only the moods that are used, and the calm one to stand in before they speak', () => {
    const line = (who: string, mood: 'happy' | 'sad') => ({ kind: 'line' as const, who, say: 'x', mood });
    const scenes = [{ place: 'p', beats: [line('a', 'sad'), line('narrator', 'happy'), line('a', 'sad')] }];
    expect([...moodsIn({ scenes })]).toEqual([['a', ['neutral', 'sad']]]);
    const asked = [{ place: 'p', beats: [...scenes[0].beats, { kind: 'quiz' as const, question: '?', choices: ['1', '2'], answer: 0, why: '' }] }];
    expect(moodsIn({ scenes: asked }).get('a')).toEqual(expect.arrayContaining(['neutral', 'happy', 'sad', 'surprised']));
  });
});

describe('the frame that is shown', () => {
  const chat = { 'frames:a:neutral:closed': 'calm', 'frames:a:neutral:open': 'calm talking', 'frames:a:happy:closed': 'happy' };
  it('is her chat sprite until she is drawn for stories', () => {
    expect(frameFor(chat, 'a', 'happy', ['closed'], 'story')).toBe('happy');
    expect(frameFor(chat, 'a', 'sad', ['open', 'half', 'closed'], 'story')).toBe('calm talking');
    expect(frameFor({}, 'a', 'happy', ['closed'], 'story')).toBeUndefined();
  });
  it('is her story pose then, in every mood, so that she does not change pictures between lines', () => {
    const frames = { ...chat, 'frames:a:story:neutral:closed': 'story calm', 'frames:a:story:sad:closed': 'story sad', 'frames:a:story:sad:half': 'story sad talking' };
    expect(frameFor(frames, 'a', 'sad', ['open', 'half', 'closed'], 'story')).toBe('story sad talking');
    expect(frameFor(frames, 'a', 'happy', ['open', 'closed'], 'story')).toBe('story calm');
    // In chats, as before.
    expect(frameFor(frames, 'a', 'sad', ['closed'])).toBe('calm');
  });
});
