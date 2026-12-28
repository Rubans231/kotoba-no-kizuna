import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { stopEngine } from './engines';

/**
 * The graphics card is the 3D world's while you are in it: ComfyUI is stopped,
 * and nothing is drawn until you leave. A picture it is in the middle of has a
 * moment to be finished; otherwise it is cut off, and drawn again afterwards.
 * (The language model and the voices go on: the people in there talk.)
 */

/** So long a picture has to be finished, ms. */
const GRACE_MS = 12_000;

let inside = 0;
/** How often drawing was cut off: what was begun before one of those is begun again. */
let cuts = 0;
let waiting: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let unwatch: (() => void) | undefined;

export const inWorld = () => inside > 0;

/** At once, if you aren't in the world; else when you leave it. */
export function outsideWorld(): Promise<void> {
  return inWorld() ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve();
}

function stopDrawing(): void {
  clearTimeout(timer);
  timer = undefined;
  unwatch?.();
  unwatch = undefined;
  const comfy = useBoundStore.getState().engines.comfy;
  if (comfy?.state === 'external') {
    // Not the app's to stop: it gives its memory back.
    void invoke('free_comfyui_memory').catch(() => {});
    return;
  }
  if (comfy?.busy) cuts++;
  stopEngine('comfy');
}

/** You went into the world. Returns what to call when you leave. */
export function enterWorld(): () => void {
  inside++;
  if (inside === 1) {
    const running = () => {
      const comfy = useBoundStore.getState().engines.comfy;
      return comfy && comfy.state !== 'stopped' ? comfy : null;
    };
    const look = () => {
      const comfy = running();
      if (!comfy) return;
      if (!comfy.busy) stopDrawing();
      else timer ??= setTimeout(stopDrawing, GRACE_MS);
    };
    look();
    // As soon as what it draws is done; or its state is only known now.
    unwatch ??= useBoundStore.subscribe((now, before) => {
      if (now.engines.comfy !== before.engines.comfy) look();
    });
  }
  let left = false;
  return () => {
    if (left) return;
    left = true;
    if (--inside > 0) return;
    clearTimeout(timer);
    timer = undefined;
    unwatch?.();
    unwatch = undefined;
    const go = waiting;
    waiting = [];
    for (const resolve of go) resolve();
  };
}

/** Every drawing goes through here: when it may, and again if it was cut off for the world. */
export async function drawing<T>(draw: () => Promise<T>): Promise<T> {
  for (;;) {
    await outsideWorld();
    const before = cuts;
    try {
      return await draw();
    } catch (err) {
      if (cuts === before) throw err;
    }
  }
}
