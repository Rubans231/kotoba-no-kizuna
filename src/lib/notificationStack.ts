/** A point on the screen, in CSS pixels. */
export interface Pos {
  x: number;
  y: number;
}

interface Size {
  width: number;
  height: number;
}

/**
 * Where the bell goes so that it stays in the window: all of it (`size`), or
 * its top left corner when the window is smaller than that.
 */
export function clampStack(pos: Pos, size: Size, view: Size): Pos {
  return {
    x: Math.round(Math.max(0, Math.min(pos.x, view.width - size.width))),
    y: Math.round(Math.max(0, Math.min(pos.y, view.height - size.height))),
  };
}

/** Where the bell is when the player never moved it: top right. */
export function defaultBellPos(size: Size, view: Size, margin = 16): Pos {
  return clampStack({ x: view.width - size.width - margin, y: margin }, size, view);
}

export interface Anchor {
  /** CSS for a `position: fixed` box beside the bell. */
  style: { top?: number; bottom?: number; left?: number; right?: number };
  maxWidth: number;
  maxHeight: number;
  /** Under the bell (it is in the top half), or over it. */
  below: boolean;
  /** Its right edge on the bell's (it is in the right half), or its left edge. */
  alignRight: boolean;
}

/**
 * The banners and the notification centre, beside the bell wherever it was
 * dragged: on the side of the window with the most room, and never out of it.
 */
export function anchorTo(bell: Pos & Size, view: Size, gap = 8, margin = 8): Anchor {
  const below = bell.y + bell.height / 2 < view.height / 2;
  const alignRight = bell.x + bell.width / 2 > view.width / 2;
  const style: Anchor['style'] = {};
  let maxHeight: number;
  if (below) {
    style.top = Math.round(bell.y + bell.height + gap);
    maxHeight = view.height - style.top - margin;
  } else {
    style.bottom = Math.round(view.height - bell.y + gap);
    maxHeight = bell.y - gap - margin;
  }
  let maxWidth: number;
  if (alignRight) {
    style.right = Math.round(Math.max(margin, view.width - bell.x - bell.width));
    maxWidth = view.width - style.right - margin;
  } else {
    style.left = Math.round(Math.max(margin, bell.x));
    maxWidth = view.width - style.left - margin;
  }
  return { style, maxWidth: Math.max(0, Math.round(maxWidth)), maxHeight: Math.max(0, Math.round(maxHeight)), below, alignRight };
}
