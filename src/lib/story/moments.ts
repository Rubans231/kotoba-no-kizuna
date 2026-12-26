import { useBoundStore } from '../../store/useBoundStore';
import { allStories, openStory } from './producer';
import { waitingMoment } from './story';

/**
 * Moments: now and then, after she answers in chat, the app fades away and
 * she has a little scene of her own (made ahead, producer.ts). Rare enough to
 * stay a surprise: not before a few replies, not twice within a while, and
 * only by chance. Setting `moments` turns them off.
 */

export const MOMENT_GAP_MS = 20 * 60_000;
export const MOMENT_AFTER_REPLIES = 4;
export const MOMENT_CHANCE = 0.3;

let lastMoment = 0;
let replies = 0;

/** Whether a moment happens now. Pure. */
export function momentDue(now: number, last: number, repliesSince: number, roll: number): boolean {
  return repliesSince >= MOMENT_AFTER_REPLIES && now - last >= MOMENT_GAP_MS && roll < MOMENT_CHANCE;
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** After a reply of hers: maybe her moment, once she has finished speaking. In the language of the chat (`language`, its subject's). */
export async function maybeMoment(characterId: string, language = ''): Promise<void> {
  const state = useBoundStore.getState();
  if (!state.settings.moments || state.playingStory) return;
  replies++;
  if (!momentDue(Date.now(), lastMoment, replies, Math.random())) return;
  const moment = waitingMoment(allStories(), characterId, language);
  if (!moment) return;
  lastMoment = Date.now();
  replies = 0;
  // Not over her voice: when she's done, and a breath later.
  for (let waited = 0; useBoundStore.getState().speaking && waited < 60_000; waited += 400) await sleep(400);
  await sleep(1800);
  const now = useBoundStore.getState();
  if (now.activeTab !== 'chat' || now.playingStory) return;
  openStory(moment);
}
