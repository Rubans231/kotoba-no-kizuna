import { describe, expect, it } from 'vitest';
import { clampStack, stackOrder } from './notificationStack';

const ids = (list: { id: string }[]) => list.map((n) => n.id);

describe('stackOrder', () => {
  const news = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const work = [{ id: 'generation' }, { id: 'studio' }];

  it('puts the newest on top and the work going on behind', () => {
    expect(ids(stackOrder(news, work, null))).toEqual(['c', 'b', 'a', 'generation', 'studio']);
  });

  it('puts the one clicked on top', () => {
    expect(ids(stackOrder(news, work, 'a'))).toEqual(['a', 'c', 'b', 'generation', 'studio']);
    expect(ids(stackOrder(news, work, 'studio'))).toEqual(['studio', 'c', 'b', 'a', 'generation']);
  });

  it('forgets a click on one that is gone', () => {
    expect(ids(stackOrder(news, [], 'gone'))).toEqual(['c', 'b', 'a']);
  });

  it('does not change what it was given', () => {
    stackOrder(news, work, 'b');
    expect(ids(news)).toEqual(['a', 'b', 'c']);
  });
});

describe('clampStack', () => {
  const view = { width: 1000, height: 700 };
  const card = { width: 340, height: 120 };

  it('leaves a place inside the window as it is', () => {
    expect(clampStack({ x: 100, y: 200 }, card, view)).toEqual({ x: 100, y: 200 });
  });

  it('keeps all of the top card in the window', () => {
    expect(clampStack({ x: 900, y: 690 }, card, view)).toEqual({ x: 660, y: 580 });
    expect(clampStack({ x: -20, y: -5 }, card, view)).toEqual({ x: 0, y: 0 });
  });

  it('follows the window when it gets smaller', () => {
    expect(clampStack({ x: 660, y: 580 }, card, { width: 800, height: 500 })).toEqual({ x: 460, y: 380 });
  });

  it('keeps the top left corner in a window smaller than the card', () => {
    expect(clampStack({ x: 50, y: 10 }, card, { width: 300, height: 100 })).toEqual({ x: 0, y: 0 });
  });

  it('rounds to whole pixels', () => {
    expect(clampStack({ x: 10.6, y: 20.2 }, card, view)).toEqual({ x: 11, y: 20 });
  });
});
