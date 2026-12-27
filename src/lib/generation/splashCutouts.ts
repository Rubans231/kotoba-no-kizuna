import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt, hasBuiltInArt } from '../../data/companionArt';
import { COMPANIONS } from '../../data/companions';
import { resolvePersona } from '../personaResolver';
import { fileName } from '../storage';
import { asset, recordAsset } from './assets';
import { pooledPersonas } from './companionPool';
import type { Producer } from './queue';

/**
 * Her splash art cut out of its background (SAM2), for the silhouettes of
 * the summon reel. Kept as `splashcut:<id>:<splash file>`, so a new splash
 * gets a new cutout. Made on the CPU with SAM2; no ComfyUI needed.
 */
export const SPLASH_CUTOUTS = 'Summon silhouettes';

/** The splash to cut out: shipped, or drawn for her. */
function splashOf(characterId: string): string | null {
  return builtInArt(characterId)?.splash ?? useBoundStore.getState().characterArt[characterId]?.splashImagePath ?? null;
}

export const splashCutKey = (characterId: string, splash: string) => `splashcut:${characterId}:${fileName(splash)}`;

/** Her splash cut out, if it has been made (for her splash as it is now). */
export function splashCutout(characterId: string): string | null {
  const splash = splashOf(characterId);
  return splash ? (asset(splashCutKey(characterId, splash)) ?? null) : null;
}

/** Everyone the reel can show: the built-in companions and every companion owned. */
export function reelCharacters(): string[] {
  const owned = Object.values(useBoundStore.getState().companions).map((c) => c.characterId);
  return [...new Set([...Object.keys(COMPANIONS).filter(hasBuiltInArt), ...owned])];
}

/** And those who may be won next: the reel stops on them the moment they are. */
const cutCharacters = () => [...new Set([...reelCharacters(), ...pooledPersonas().map((p) => p.characterId)])];

async function cut(characterId: string, splash: string): Promise<void> {
  // Shipped art is a WebP in the app; it is stored as a file first.
  const path = splash.startsWith('/characters/')
    ? await invoke<string>('store_sprite', { bytes: Array.from(new Uint8Array(await (await fetch(splash)).arrayBuffer())) })
    : splash;
  await recordAsset(splashCutKey(characterId, splash), await invoke<string>('cut_out_image', { path }));
}

export const splashCutouts: Producer = {
  group: SPLASH_CUTOUTS,
  available: () => true,
  missing: () =>
    cutCharacters().flatMap((characterId) => {
      const splash = splashOf(characterId);
      if (!splash || asset(splashCutKey(characterId, splash))) return [];
      const name = (resolvePersona(characterId, useBoundStore.getState().proceduralCharacters) ?? pooledPersonas().find((p) => p.characterId === characterId))?.displayName ?? characterId;
      return [{ key: splashCutKey(characterId, splash), label: `${name}'s silhouette`, run: () => cut(characterId, splash) }];
    }),
};
