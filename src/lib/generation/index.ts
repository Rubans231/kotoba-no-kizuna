import { useBoundStore } from '../../store/useBoundStore';
import { loadGeneratedAssets } from '../db';
import { requestGeneration } from './queue';

let started = false;

/** Loads what was made before and starts making what is missing. Call once the app is ready. */
export async function startGeneration(): Promise<void> {
  useBoundStore.getState().setGeneratedAssets(await loadGeneratedAssets());
  if (!started) {
    started = true;
  }
  requestGeneration();
}
