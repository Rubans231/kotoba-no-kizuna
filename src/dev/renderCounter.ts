/**
 * Development only: counts which components re-render, per commit, like
 * React DevTools' "highlight updates". Must load before React: it listens on
 * the global hook React reports its commits to. window.__renderCounts.
 */
interface Fiber {
  tag: number;
  type: unknown;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null;
  memoizedProps: unknown;
  memoizedState: unknown;
}
const counts: Record<string, number> = {};
const w = window as unknown as { __renderCounts: typeof counts; __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
w.__renderCounts = counts;

const nameOf = (type: unknown): string => {
  if (typeof type === 'function') return (type as { displayName?: string; name?: string }).displayName || (type as { name: string }).name || 'Anonymous';
  if (type && typeof type === 'object' && 'render' in type) return nameOf((type as { render: unknown }).render);
  if (type && typeof type === 'object' && 'type' in type) return nameOf((type as { type: unknown }).type);
  return '?';
};

const didRender = (fiber: Fiber) =>
  [0, 1, 11, 14, 15].includes(fiber.tag) && (!fiber.alternate || fiber.memoizedProps !== fiber.alternate.memoizedProps || fiber.memoizedState !== fiber.alternate.memoizedState);

/** Per commit, the outermost components that rendered: where each update started. */
const roots: Record<string, number> = {};
(window as unknown as { __renderRoots: typeof roots }).__renderRoots = roots;
let outermost: string[] = [];

function walk(fiber: Fiber | null, parentRendered = false) {
  while (fiber) {
    // A subtree React skipped in this commit still holds the fibers of an earlier
    // one: its child is the same object as its alternate's (as React DevTools checks).
    if (fiber.alternate && fiber.child === fiber.alternate.child && !didRender(fiber)) {
      fiber = fiber.sibling;
      continue;
    }
    // Function, class, forwardRef, memo components.
    if ([0, 1, 11, 14, 15].includes(fiber.tag)) {
      const rendered = didRender(fiber);
      if (rendered) {
        const name = nameOf(fiber.type);
        counts[name] = (counts[name] ?? 0) + 1;
        if (!parentRendered) outermost.push(name);
      }
      walk(fiber.child, parentRendered || rendered);
      fiber = fiber.sibling;
      continue;
    }
    walk(fiber.child, parentRendered);
    fiber = fiber.sibling;
  }
}

w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  supportsFiber: true,
  renderers: new Map(),
  inject: () => 1,
  onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
    outermost = [];
    walk(root.current.child);
    for (const name of new Set(outermost)) roots[name] = (roots[name] ?? 0) + 1;
  },
  onCommitFiberUnmount: () => {},
  onPostCommitFiberRoot: () => {},
  checkDCE: () => {},
};
export {};
