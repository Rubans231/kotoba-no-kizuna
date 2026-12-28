import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import { CHIBI_NEGATIVE, CHIBI_POSES, CHIBI_SIZE, chibiKey, chibiPrompt, chibiRefKey, featuredFive } from '../chibi';
import type { ChibiPose } from '../chibi';
import { deleteGeneratedAsset } from '../db';
import { monthOf } from '../shop';
import { resolvePersona } from '../personaResolver';
import { lookOf } from '../studioState';
import { today } from '../today';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import { withoutFaceTags } from './expressionFrames';
import { hurry } from './queue';
import type { GenerationTask, Producer } from './queue';

/** The name of the group in the progress bar. */
export const CHIBI_FRAMES = 'Chibi pawn';

/** A chibi the face detector finds two heads in is drawn again, this many times at most. */
const REDRAWS = 2;

/** Her sprite as a file to draw from: shipped art is stored once. */
async function reference(characterId: string): Promise<string | null> {
  const known = asset(chibiRefKey(characterId));
  if (known) return known;
  const { characterArt } = useBoundStore.getState();
  const source = builtInArt(characterId)?.sprite ?? characterArt[characterId]?.spriteImagePath;
  if (!source) return null;
  const path = source.startsWith('/characters/')
    ? await invoke<string>('store_sprite', { bytes: Array.from(new Uint8Array(await (await fetch(source)).arrayBuffer())) })
    : source;
  await recordAsset(chibiRefKey(characterId), path);
  return path;
}

/** How many faces are in a drawn chibi, or null if the detector can't say (she is then kept). */
function faces(path: string): Promise<number | null> {
  return invoke<number>('count_faces', { path }).catch(() => null);
}

/** Deletes pictures that are no longer used (only ever inside generated_images). */
async function discard(paths: string[]): Promise<void> {
  if (paths.length) await invoke('delete_media', { paths }).catch(() => {});
}

async function draw(characterId: string, pose: ChibiPose): Promise<void> {
  await waitToDraw();
  const { proceduralCharacters, studioStates } = useBoundStore.getState();
  const persona = resolvePersona(characterId, proceduralCharacters);
  const ref = await reference(characterId);
  if (!persona || !ref) throw new Error('She has no sprite to draw a chibi from yet');
  const tags = withoutFaceTags(lookOf(persona, studioStates[characterId]).tags);
  const rejected: string[] = [];
  let path = '';
  for (let attempt = 0; attempt <= REDRAWS; attempt++) {
    path = await drawing(() => invoke<string>('generate_character_image', {
      kind: 'single_ipa',
      positivePrompt: chibiPrompt(tags, pose),
      negativePrompt: CHIBI_NEGATIVE,
      referenceImagePaths: [ref],
      inputImagePath: null,
      maskPng: null,
      loraName: null,
      loraWeight: null,
      width: CHIBI_SIZE.width,
      height: CHIBI_SIZE.height,
      cutout: true,
      // Her look carries over, the proportions and the pose do not.
      referenceStrength: 0.45,
      background: true,
    }));
    // Two heads on one body: drawn again, with another seed. The last try is kept whatever it is.
    const found = attempt < REDRAWS ? await faces(path) : null;
    if (found === null || found <= 1) break;
    rejected.push(path);
  }
  await discard(rejected);
  await recordAsset(chibiKey(characterId, pose), path);
}

/** The featured five-star of this month first, then next month's. */
export function featuredIds(day: string): string[] {
  const [year, month] = monthOf(day).split('-').map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  return [...new Set([featuredFive(monthOf(day)).characterId, featuredFive(next).characterId])];
}

/** The progress bar's line for a pose being drawn. */
export function chibiLabel(characterId: string, pose: ChibiPose): string {
  return `${resolvePersona(characterId, useBoundStore.getState().proceduralCharacters)?.displayName ?? characterId}: chibi, ${pose}`;
}

export const chibiFrames: Producer = {
  group: CHIBI_FRAMES,
  available: canDraw,
  missing: () =>
    featuredIds(today()).flatMap((id): GenerationTask[] =>
      CHIBI_POSES.filter((pose) => !asset(chibiKey(id, pose))).map((pose) => ({
        key: chibiKey(id, pose),
        label: chibiLabel(id, pose),
        run: () => draw(id, pose),
      })),
    ),
};

/**
 * Draws these poses of her chibi again (one that came out wrong): forgets them
 * and their files, so the background generation sees them missing, and draws them next.
 */
export async function redrawChibi(characterId: string, poses: readonly ChibiPose[] = CHIBI_POSES): Promise<void> {
  const old: string[] = [];
  for (const pose of poses) {
    const key = chibiKey(characterId, pose);
    const path = asset(key);
    if (path) old.push(path);
    useBoundStore.getState().dropGeneratedAssets(key);
    await deleteGeneratedAsset(key);
  }
  await discard(old);
  hurry(CHIBI_FRAMES, `chibi:${characterId}:`);
}
