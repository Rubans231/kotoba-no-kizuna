import { useBoundStore } from '../../store/useBoundStore';
import { saveGeneratedAsset } from '../db';

/** Something the background generation made, by key; undefined until it is made. */
export function asset(key: string): string | undefined {
  return useBoundStore.getState().generatedAssets[key];
}

export async function recordAsset(key: string, value: string): Promise<void> {
  useBoundStore.getState().putGeneratedAsset(key, value);
  await saveGeneratedAsset(key, value);
}

/** Whether ComfyUI can draw: set up for the app to start, or running. */
export function canDraw(): boolean {
  const comfy = useBoundStore.getState().engines.comfy;
  return Boolean(comfy && (!comfy.problem || comfy.state === 'external'));
}
