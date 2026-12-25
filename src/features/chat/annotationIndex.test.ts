import { describe, expect, it } from 'vitest';
import type { Annotation } from '../../core/types/chat';
import { annotationsOf } from './annotationIndex';

const note = (id: string, messageId: string): Annotation => ({ id, messageId, start: 0, end: 1, meaning: '', context: '', createdAt: '' });

describe('the explained passages of a message', () => {
  it('are those with its id, in order', () => {
    const all = [note('a', 'm1'), note('b', 'm2'), note('c', 'm1')];
    expect(annotationsOf(all, 'm1').map((a) => a.id)).toEqual(['a', 'c']);
    expect(annotationsOf(all, 'm3')).toEqual([]);
  });

  it('are the same array while the list is the same, and follow a new list', () => {
    const all = [note('a', 'm1')];
    expect(annotationsOf(all, 'm1')).toBe(annotationsOf(all, 'm1'));
    const added = [...all, note('b', 'm1')];
    expect(annotationsOf(added, 'm1').map((a) => a.id)).toEqual(['a', 'b']);
  });
});
