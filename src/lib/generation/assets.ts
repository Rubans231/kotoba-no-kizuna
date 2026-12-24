import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { waitForQuiet } from './quiet';
import { saveGeneratedAsset } from '../db';

/** Something the background generation made, by key; undefined until it is made. */
export function asset(key: string): string | undefined {
  return useBoundStore.getState().generatedAssets[key];
}

export async function recordAsset(key: string, value: string): Promise<void> {
  useBoundStore.getState().putGeneratedAsset(key, value);
  await saveGeneratedAsset(key, value);
}

/**
 * Before drawing in the background: waits out a conversation, and meanwhile
 * has ComfyUI give back its memory, so that the voice and the language model fit.
 */
export function waitToDraw(): Promise<void> {
  return waitForQuiet(() => invoke('free_comfyui_memory').catch(() => {}));
}

/** Whether ComfyUI can draw: set up for the app to start, or running. */
export function canDraw(): boolean {
  const comfy = useBoundStore.getState().engines.comfy;
  return Boolean(comfy && (!comfy.problem || comfy.state === 'external'));
}
