import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** How far each layer drifts at the edge of the stage, in px: the scene away from the pointer, she towards it. */
const SCENE = { x: -9, y: -5 };
const FIGURE = { x: 7, y: 3 };
/** How quickly the layers catch up with the pointer (per second). */
const FOLLOW = 5;

/**
 * Depth on the chat stage: the scene (and a figure, if given) drift as the
 * pointer moves. The companion on the chat stage isn't moved: her `translate`
 * is her voice's nods. One animation frame loop, running only while they move,
 * writes translate3d to the two layers (compositor-only, nothing is
 * re-laid out or re-painted); the pointer only sets where they head.
 */
export function useParallax(stage: RefObject<HTMLElement | null>, layers: { scene: string; figure?: string }, on: boolean): void {
  const target = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const root = stage.current;
    if (!root || !on) return;
    const now = { x: 0, y: 0 };
    let frame = 0;
    let last = 0;
    const scene = () => root.querySelector<HTMLElement>(layers.scene);
    const figure = () => (layers.figure ? root.querySelector<HTMLElement>(layers.figure) : null);
    const step = (time: number) => {
      const dt = last ? Math.min(0.05, (time - last) / 1000) : 1 / 60;
      last = time;
      const k = 1 - Math.exp(-FOLLOW * dt);
      now.x += (target.current.x - now.x) * k;
      now.y += (target.current.y - now.y) * k;
      const s = scene();
      const f = figure();
      if (s) s.style.transform = `translate3d(${(now.x * SCENE.x).toFixed(2)}px, ${(now.y * SCENE.y).toFixed(2)}px, 0) scale(1.06)`;
      if (f) f.style.translate = `${(now.x * FIGURE.x).toFixed(2)}px ${(now.y * FIGURE.y).toFixed(2)}px`;
      // Settled: the loop rests until the pointer moves again.
      if (Math.abs(target.current.x - now.x) + Math.abs(target.current.y - now.y) > 0.002) frame = requestAnimationFrame(step);
      else {
        frame = 0;
        last = 0;
      }
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const move = (e: PointerEvent) => {
      const box = root.getBoundingClientRect();
      target.current = { x: ((e.clientX - box.left) / box.width) * 2 - 1, y: ((e.clientY - box.top) / box.height) * 2 - 1 };
      wake();
    };
    const leave = () => {
      target.current = { x: 0, y: 0 };
      wake();
    };
    root.addEventListener('pointermove', move, { passive: true });
    root.addEventListener('pointerleave', leave);
    return () => {
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(frame);
    };
  }, [stage, layers.scene, layers.figure, on]);
}
