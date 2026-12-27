import { describe, expect, it } from 'vitest';
import { inOrder, moveGroup } from './order';

describe('the order of the background generation', () => {
  it("is the app's until the player changes it", () => {
    expect(inOrder(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c']);
    expect(inOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  it('puts a new group after the one it follows, and forgets one that is gone', () => {
    expect(inOrder(['a', 'new', 'b'], ['b', 'gone', 'a'])).toEqual(['b', 'a', 'new']);
    expect(inOrder(['new', 'a'], ['a'])).toEqual(['new', 'a']);
  });

  it('moves a group past the ones that are shown', () => {
    const order = ['a', 'empty', 'b', 'c'];
    const shown = ['a', 'b', 'c'];
    expect(moveGroup(order, shown, 'b', -1)).toEqual(['b', 'a', 'empty', 'c']);
    expect(moveGroup(order, shown, 'a', 1)).toEqual(['empty', 'b', 'a', 'c']);
    expect(moveGroup(order, shown, 'c', 'top')).toEqual(['c', 'a', 'empty', 'b']);
    expect(moveGroup(order, shown, 'a', -1)).toEqual(order);
    expect(moveGroup(order, shown, 'c', 1)).toEqual(order);
  });
});
