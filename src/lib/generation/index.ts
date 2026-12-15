import { useBoundStore } from '../../store/useBoundStore';
import { loadGeneratedAssets } from '../db';
import { addProducer, requestGeneration } from './queue';
import { shopPictures } from './shopPictures';

let started = false;

/** Loads what was made before and starts making what is missing. Call once the app is ready. */
export async function startGeneration(): Promise<void> {
  useBoundStore.getState().setGeneratedAssets(await loadGeneratedAssets());
  if (!started) {
    started = true;
    addProducer(shopPictures);
  }
  requestGeneration();
}
