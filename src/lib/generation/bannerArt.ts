import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { EVENTS, eventOn, nextEvent } from '../../data/calendar';
import type { SeasonEvent } from '../../data/calendar';
import { BASE_NEGATIVE } from '../renderImage';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import type { Producer } from './queue';

const WIDTH = 1216;
const HEIGHT = 640;
const STYLE = 'anime style background art, wide landscape, no humans, scenery, soft light, highly detailed, atmospheric, depth';
const NEGATIVE = `${BASE_NEGATIVE}, person, girl, boy, hands, text, logo, watermark, cropped`;

/** The name of the group in the progress bar. */
export const BANNER_ART = 'Banner backgrounds';

export const bannerArtKey = (eventId: string) => `banner:${eventId}`;

async function draw(event: SeasonEvent): Promise<void> {
  await waitToDraw();
  const path = await drawing(() => invoke<string>('generate_character_image', {
    kind: 't2i_base',
    positivePrompt: `${event.scene}, ${STYLE}`,
    negativePrompt: NEGATIVE,
    referenceImagePaths: [],
    inputImagePath: null,
    maskPng: null,
    loraName: null,
    loraWeight: null,
    width: WIDTH,
    height: HEIGHT,
    cutout: false,
    background: true,
  }));
  await recordAsset(bannerArtKey(event.id), path);
}

/** The event on now first, then the next, then the rest of the year. */
export function inOrder(now: Date): SeasonEvent[] {
  const current = eventOn(now);
  const next = nextEvent(current);
  const seen = new Set<string>();
  return [current, next, ...EVENTS].filter((event) => !seen.has(event.id) && !!seen.add(event.id));
}

/** A background for every event of the calendar's banner. */
export const bannerArt: Producer = {
  group: BANNER_ART,
  available: canDraw,
  missing: () =>
    inOrder(new Date())
      .filter((event) => !asset(bannerArtKey(event.id)))
      .map((event) => ({ key: bannerArtKey(event.id), label: event.name, run: () => draw(event) })),
};
