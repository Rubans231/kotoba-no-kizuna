import { useBoundStore } from '../../store/useBoundStore';
import { loadGeneratedAssets } from '../db';
import { companionPool } from './companionPool';
import { expressionFrames } from './expressionFrames';
import { addProducer, requestGeneration } from './queue';
import { shopPictures } from './shopPictures';

let started = false;

/** Loads what was made before and starts making what is missing. Call once the app is ready. */
export async function startGeneration(): Promise<void> {
  useBoundStore.getState().setGeneratedAssets(await loadGeneratedAssets());
  if (!started) {
    started = true;
    // Companions first: a pull waits for them, while pictures are decoration.
    addProducer(companionPool);
    addProducer(shopPictures);
    addProducer(expressionFrames);
  }
  requestGeneration();
}
