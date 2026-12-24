import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CharacterArt } from '../core/types/characterArt';
import type { StudioState } from '../core/types/studio';
import { deleteGeneratedAsset, upsertCharacterArt } from './db';
import { patchStudioState } from './studioState';
import { resolvePersona } from './personaResolver';
import { queueMissingArt } from './artQueue';
import { requestGeneration } from './generation/queue';
import { rollDesign } from './studioActions';

/**
 * At startup: are the pictures the app knows about still on disk? A picture
 * deleted by hand shows as a broken image. What is missing can be made again:
 * her chat scene, sprite and splash by the art queue, expression frames and
 * the rest by the background generation, and her design by the Studio.
 */

/** The art fields of a character that are files. */
const ART_FIELDS = ['chatBackgroundImagePath', 'spriteImagePath', 'splashImagePath', 'bannerImagePath', 'baseImagePath'] as const;
type ArtField = (typeof ART_FIELDS)[number];

const ART_LABEL: Record<ArtField, string> = {
  chatBackgroundImagePath: 'chat scene',
  spriteImagePath: 'sprite',
  splashImagePath: 'splash art',
  bannerImagePath: 'banner',
  baseImagePath: 'portrait',
};

export interface MissingForCharacter {
  characterId: string;
  name: string;
  /** Her art fields whose file is gone. */
  art: ArtField[];
  /** Studio images that are gone (design, views, training set). */
  studio: string[];
  /** Whether nothing of her design is left: it has to be drawn again. */
  designLost: boolean;
  /** Generated assets of hers (expression frames, chibi poses) that are gone, by key. */
  assets: string[];
}

export interface ArtCheck {
  characters: MissingForCharacter[];
  /** Generated assets that aren't a character's (shop pictures, banner art), by key. */
  otherAssets: string[];
  /** Files missing in all. */
  files: number;
}

/** Whether a stored value is a file path (some generated assets are JSON). */
export const isPath = (value: string | null | undefined): value is string =>
  Boolean(value) && !/[\n{}[\]]/.test(value as string) && (/^\//.test(value as string) || /^[A-Za-z]:[\\/]/.test(value as string));

/** Which character a generated asset belongs to, by its key (`frames:<id>:...`, `chibi:<id>:...`). */
export function assetOwner(key: string): string | null {
  const match = /^(frames|chibi|splashcut):([^:]+):/.exec(key);
  return match ? match[2] : null;
}

interface Snapshot {
  owned: string[];
  characterArt: Record<string, CharacterArt>;
  studioStates: Record<string, StudioState>;
  generatedAssets: Record<string, string>;
  name: (characterId: string) => string;
}

/** Every file path the app relies on, for the check. */
export function pathsToCheck({ owned, characterArt, studioStates, generatedAssets }: Snapshot): string[] {
  const paths = new Set<string>();
  for (const id of owned) {
    const art = characterArt[id];
    for (const field of ART_FIELDS) if (isPath(art?.[field])) paths.add(art![field] as string);
    const studio = studioStates[id];
    if (studio) for (const path of studioPaths(studio)) paths.add(path);
  }
  for (const value of Object.values(generatedAssets)) if (isPath(value)) paths.add(value);
  return [...paths];
}

function studioPaths(studio: StudioState): string[] {
  return [studio.baseImagePath, ...studio.viewProfilePaths, ...studio.trainingSetPaths.map((t) => t.path)].filter(isPath);
}

/** What is missing, given the set of paths that aren't on disk. Pure. */
export function findMissing(snapshot: Snapshot, gone: Set<string>): ArtCheck {
  const byCharacter = new Map<string, MissingForCharacter>();
  const entry = (characterId: string) => {
    let found = byCharacter.get(characterId);
    if (!found) {
      found = { characterId, name: snapshot.name(characterId), art: [], studio: [], designLost: false, assets: [] };
      byCharacter.set(characterId, found);
    }
    return found;
  };
  for (const id of snapshot.owned) {
    const art = snapshot.characterArt[id];
    for (const field of ART_FIELDS) if (isPath(art?.[field]) && gone.has(art![field] as string)) entry(id).art.push(field);
    const studio = snapshot.studioStates[id];
    if (studio) {
      const paths = studioPaths(studio);
      const lost = paths.filter((p) => gone.has(p));
      if (lost.length) {
        const e = entry(id);
        e.studio = lost;
        e.designLost = lost.length === paths.length;
      }
    }
  }
  const otherAssets: string[] = [];
  for (const [key, value] of Object.entries(snapshot.generatedAssets)) {
    if (!isPath(value) || !gone.has(value)) continue;
    const owner = assetOwner(key);
    if (owner && snapshot.owned.includes(owner)) entry(owner).assets.push(key);
    else otherAssets.push(key);
  }
  return { characters: [...byCharacter.values()], otherAssets, files: gone.size };
}

/** What this character is missing, in words: "sprite, splash art and 6 expression frames". */
export function describe(missing: MissingForCharacter): string {
  const parts: string[] = missing.art.map((f) => ART_LABEL[f]);
  if (missing.designLost) parts.push('her design');
  else if (missing.studio.length) parts.push(`${missing.studio.length} Studio image${missing.studio.length > 1 ? 's' : ''}`);
  if (missing.assets.length) parts.push(`${missing.assets.length} animation frame${missing.assets.length > 1 ? 's' : ''}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
}

function snapshot(): Snapshot {
  const { companions, characterArt, studioStates, generatedAssets, proceduralCharacters } = useBoundStore.getState();
  const owned = [...new Set(Object.values(companions).map((c) => c.characterId))];
  return { owned, characterArt, studioStates, generatedAssets, name: (id) => resolvePersona(id, proceduralCharacters)?.displayName ?? id };
}

/** Looks on disk for every picture the app relies on. */
export async function checkArt(): Promise<ArtCheck> {
  const now = snapshot();
  const gone = new Set(await invoke<string[]>('missing_files', { paths: pathsToCheck(now) }));
  return findMissing(now, gone);
}

async function dropAsset(key: string): Promise<void> {
  useBoundStore.setState((s) => {
    const rest = { ...s.generatedAssets };
    delete rest[key];
    return { generatedAssets: rest };
  });
  await deleteGeneratedAsset(key);
}

/**
 * Makes what is missing again: forgets every missing file, so that the art
 * queue, the background generation and the Studio see it as never made.
 */
export async function remakeMissing(check: ArtCheck): Promise<void> {
  const { characterArt, studioStates, upsertCharacterArtInStore } = useBoundStore.getState();
  for (const missing of check.characters) {
    const art = characterArt[missing.characterId];
    if (art && missing.art.length) {
      const cleared: CharacterArt = { ...art };
      for (const field of missing.art) cleared[field] = null;
      if (missing.art.includes('spriteImagePath')) cleared.spriteSource = 'none';
      if (missing.art.includes('splashImagePath')) cleared.splashSource = 'none';
      upsertCharacterArtInStore(cleared);
      await upsertCharacterArt(cleared);
    }
    const studio = studioStates[missing.characterId];
    if (studio && missing.studio.length && !missing.designLost) {
      // What is left of her images stands in for what is gone.
      const lost = new Set(missing.studio);
      const training = studio.trainingSetPaths.filter((t) => !lost.has(t.path));
      const views = studio.viewProfilePaths.filter((p) => !lost.has(p));
      const base = studio.baseImagePath && !lost.has(studio.baseImagePath) ? studio.baseImagePath : (training.find((t) => t.framing !== 'full_body')?.path ?? training[0]?.path ?? views[0] ?? null);
      patchStudioState(missing.characterId, { baseImagePath: base, viewProfilePaths: views, trainingSetPaths: training });
    }
    for (const key of missing.assets) await dropAsset(key);
  }
  for (const key of check.otherAssets) await dropAsset(key);
  // Her design is gone altogether: drawn again from her description, for the player to look at.
  for (const missing of check.characters.filter((m) => m.designLost)) await rollDesign(missing.characterId, { newLook: false }).catch(() => {});
  queueMissingArt(check.characters.map((m) => m.characterId));
  requestGeneration();
}
