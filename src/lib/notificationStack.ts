/** A point on the screen, in CSS pixels. */
export interface Pos {
  x: number;
  y: number;
}

/**
 * The stack from the top card down: what just happened, newest first, then the
 * work going on (it stays, so it goes behind what comes and goes). The one the
 * player clicked is on top of them all.
 */
export function stackOrder<T extends { id: string }>(news: T[], work: T[], front: string | null): T[] {
  const ordered = [...news].reverse().concat(work);
  const picked = ordered.findIndex((n) => n.id === front);
  if (picked > 0) ordered.unshift(...ordered.splice(picked, 1));
  return ordered;
}

/**
 * Where the stack goes so that it stays in the window: all of its top card
 * (`size`), or its top left corner when the window is smaller than that.
 */
export function clampStack(pos: Pos, size: { width: number; height: number }, view: { width: number; height: number }): Pos {
  return {
    x: Math.round(Math.max(0, Math.min(pos.x, view.width - size.width))),
    y: Math.round(Math.max(0, Math.min(pos.y, view.height - size.height))),
  };
}
