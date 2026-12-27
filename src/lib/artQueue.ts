import { useBoundStore } from '../store/useBoundStore';
import { artSourceRank } from '../core/types/characterArt';
import type { ArtSource } from '../core/types/characterArt';
import { hasBuiltInArt } from '../data/companionArt';
import { designApproved } from '../core/types/studio';
import { resolvePersona } from './personaResolver';
import { generateChatScene, generateSplash, generateSprite } from './characterArt';
import { isTrainingActive, waitForTrainingIdle } from './gpuGate';
import { failsForAll, offerFix } from './recover';

/**
 * Background queue for character art: the chat scene, the layered sprite and
 * the gacha splash. One job at a time; each waits out any LoRA training in
 * progress (gpuGate.ts). Everything here is optional polish - if ComfyUI
 * isn't running the queue logs once, drops what's left, and the app carries
 * on with its plain UI.
 */

export type ArtJobKind = 'scene' | 'sprite' | 'splash';

interface ArtJob {
  characterId: string;
  kind: ArtJobKind;
}

const pending: ArtJob[] = [];
let running = false;

const keyOf = (job: ArtJob) => `${job.characterId}:${job.kind}`;

function log(level: 'info' | 'success' | 'error', message: string): void {
  useBoundStore.getState().addLog(level, message);
}

/**
 * What a character still needs: anything missing, plus sprite/splash art
 * that was drawn before a better source existed (see resolveArtIdentity). The
 * scene has no character in it, so it's generated once and never upgraded; the
 * others wait until the player has approved her design in the Studio tab,
 * and are drawn from it at once.
 * Built-in companions come with their art.
 */
function jobsNeeded(characterId: string, splashFirst: boolean): ArtJob[] {
  if (hasBuiltInArt(characterId)) return [];
  const { characterArt, studioStates, settings } = useBoundStore.getState();
  const art = characterArt[characterId];
  const studio = studioStates[characterId];
  const approved = designApproved(studio);
  const best: ArtSource = settings.loraEnabled && studio?.loraPath ? 'lora' : 'ipadapter';
  const needsRedraw = (path: string | null | undefined, source: ArtSource | undefined) =>
    approved && (!path || artSourceRank(source ?? 'none') < artSourceRank(best));

  const splash: ArtJob[] = needsRedraw(art?.splashImagePath, art?.splashSource) ? [{ characterId, kind: 'splash' }] : [];
  const scene: ArtJob[] = art?.chatBackgroundImagePath ? [] : [{ characterId, kind: 'scene' }];
  const sprite: ArtJob[] = needsRedraw(art?.spriteImagePath, art?.spriteSource) ? [{ characterId, kind: 'sprite' }] : [];

  return splashFirst ? [...splash, ...scene, ...sprite] : [...scene, ...sprite, ...splash];
}

/**
 * Queue whatever art these characters are missing. `urgent` puts the work at
 * the front of the line and draws the splash first - used when the player has
 * just approved her images and is waiting to see it.
 */
export function queueMissingArt(characterIds: string | string[], opts: { urgent?: boolean } = {}): void {
  const ids = Array.isArray(characterIds) ? characterIds : [characterIds];
  const setArtInFlight = useBoundStore.getState().setArtInFlight;
  const fresh: ArtJob[] = [];

  for (const characterId of ids) {
    for (const job of jobsNeeded(characterId, opts.urgent ?? false)) {
      const key = keyOf(job);
      if (useBoundStore.getState().artInFlight.includes(key)) continue; // already queued or running
      setArtInFlight(key, true);
      fresh.push(job);
    }
  }
  if (fresh.length === 0) return;

  if (opts.urgent) pending.unshift(...fresh);
  else pending.push(...fresh);
  void runArtQueue();
}

/** What waits to be drawn, in order, with the key its picture has. */
export const queuedArt = () => pending.map((job) => ({ ...job, key: keyOf(job) }));

const ART_NAMES: Record<ArtJobKind, string> = { scene: 'chat background', sprite: 'sprite', splash: 'splash art' };
/** "Mio: splash art". */
export const artJobLabel = ({ characterId, kind }: ArtJob, generated: Parameters<typeof resolvePersona>[1]) =>
  `${resolvePersona(characterId, generated)?.displayName ?? 'A character'}: ${ART_NAMES[kind]}`;

/** This picture next, after the one in hand. */
export function drawArtNext(key: string): void {
  const at = pending.findIndex((job) => keyOf(job) === key);
  if (at > 0) pending.unshift(...pending.splice(at, 1));
}

/** Returns whose art was dropped. */
function dropPending(): string[] {
  const { setArtInFlight } = useBoundStore.getState();
  const dropped = pending.splice(0);
  for (const job of dropped) setArtInFlight(keyOf(job), false);
  return dropped.map((job) => job.characterId);
}

async function runJob(job: ArtJob): Promise<void> {
  const persona = resolvePersona(job.characterId, useBoundStore.getState().proceduralCharacters);
  if (!persona) return; // discarded while queued
  // Reopened or started over while queued: she is drawn once approved again.
  if (job.kind !== 'scene' && !designApproved(useBoundStore.getState().studioStates[job.characterId])) return;
  if (job.kind === 'scene') await generateChatScene(persona);
  else if (job.kind === 'sprite') await generateSprite(persona);
  else await generateSplash(persona);
}

async function runArtQueue(): Promise<void> {
  if (running) return;
  running = true;
  const { setArtInFlight } = useBoundStore.getState();

  try {
    let announcedWait = false;
    while (pending.length > 0) {
      const job = pending.shift() as ArtJob;

      if (isTrainingActive() && !announcedWait) {
        log('info', 'Art: LoRA training is using the GPU - art generation will resume when it finishes');
        announcedWait = true;
      }
      await waitForTrainingIdle();
      announcedWait = false;

      try {
        await runJob(job);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log('error', `Art (${job.kind}) for ${job.characterId} failed: ${message}`);
        if (failsForAll(message)) {
          log('info', "Art: ComfyUI isn't available - skipping the remaining art jobs this session");
          const dropped = [job.characterId, ...dropPending()];
          // A problem the app can fix (ComfyUI's missing packages): its button, then all of it again.
          offerFix(message, "Art: ComfyUI couldn't start", () => queueMissingArt([...new Set(dropped)]));
        }
      } finally {
        setArtInFlight(keyOf(job), false);
      }
    }
  } finally {
    running = false;
  }
}
