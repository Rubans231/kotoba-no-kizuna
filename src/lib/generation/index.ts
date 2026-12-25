import { useBoundStore } from '../../store/useBoundStore';
import { loadGeneratedAssets } from '../db';
import { bannerArt } from './bannerArt';
import { chibiFrames } from './chibiFrames';
import { companionPool, poolArt } from './companionPool';
import { expressionFrames } from './expressionFrames';
import { canDraw } from './assets';
import { addProducer, requestGeneration } from './queue';
import { shopPictures } from './shopPictures';
import { splashCutouts } from './splashCutouts';
import { stories } from '../story/producer';
import { diaries } from '../life';
import { talentWriter } from '../talentActions';
import { videoClips } from './videoClips';
import { barVoices } from '../barScript';
import { barStage } from '../barStage';
import { murmurVoices } from '../voice/murmurs';
import { favouriteCheers } from '../cheers';

let started = false;
let loaded: () => void = () => {};
/** Settles once what was made before has been loaded (the startup art check waits for it). */
export const generatedAssetsLoaded = new Promise<void>((resolve) => (loaded = resolve));

/** Loads what was made before and starts making what is missing. Call once the app is ready. */
export async function startGeneration(): Promise<void> {
  useBoundStore.getState().setGeneratedAssets(await loadGeneratedAssets());
  loaded();
  if (!started) {
    started = true;
    // A pull that is waiting for the bar to be ready: nothing goes before it.
    addProducer(barStage);
    // Companions first: a pull waits for them, while pictures are decoration.
    addProducer(companionPool);
    // Then who sits across the bar in the duel: she has to be seen.
    addProducer(poolArt);
    // And what she says there, in her own words and voice.
    addProducer(barVoices);
    addProducer(shopPictures);
    addProducer(bannerArt);
    addProducer(chibiFrames);
    // Quick, and without ComfyUI: SAM2 on the CPU.
    addProducer(splashCutouts);
    addProducer(expressionFrames);
    // Their days: a few lines each, so they have lived while you were away.
    addProducer(diaries);
    // The favourite's greetings, cheers and poses: she shows up every day.
    addProducer(favouriteCheers);
    // Her "mhm" while listening: a few words, written and voiced once per language.
    addProducer(murmurVoices);
    // Each generated companion's own talents.
    addProducer(talentWriter);
    // Stories and moments: written, drawn, found and voiced ahead.
    addProducer(stories);
    // Last: a video holds the card for minutes.
    addProducer(videoClips);
  }
  requestGeneration();
  watchEngines();
}

/**
 * The engine status can arrive after the first request, or ComfyUI can be
 * started later. Asks again when drawing becomes possible, and now and then
 * in case something was missed.
 */
let watching = false;
function watchEngines(): void {
  if (watching) return;
  watching = true;
  let could = canDraw();
  useBoundStore.subscribe(() => {
    const can = canDraw();
    if (can && !could) requestGeneration();
    could = can;
  });
  setInterval(requestGeneration, 5 * 60_000);
}
