import { useBoundStore } from '../../store/useBoundStore';
import type { ProceduralCharacterPersona } from '../../core/types/proceduralCharacter';
import { COMPANIONS } from '../../data/companions';
import { generateProceduralCharacter } from '../characterGenerator';
import { deleteGeneratedAssets } from '../db';
import type { RandomBannerRarity } from '../randomBanner';
import { recordAsset } from './assets';
import type { Producer } from './queue';
import { waitForQuiet } from './quiet';

/**
 * Companions made ahead, so that a Random banner hit or the shop's companion
 * of the month joins at once instead of after the language model has
 * written her. Kept in generated_assets as `pool:<rarity>:<id>`.
 */
const WANTED: Record<RandomBannerRarity, number> = { 3: 2, 4: 1, 5: 1 };

const PREFIX = 'pool:';

function pooled(rarity: RandomBannerRarity): [string, ProceduralCharacterPersona][] {
  return Object.entries(useBoundStore.getState().generatedAssets)
    .filter(([key]) => key.startsWith(`${PREFIX}${rarity}:`))
    .map(([key, value]) => [key, JSON.parse(value) as ProceduralCharacterPersona]);
}

/** What every companion is good at, also those waiting in the pool, so that a new one is good at something else. */
export function takenSpecialties(): string[] {
  const { proceduralCharacters, generatedAssets } = useBoundStore.getState();
  const waiting = Object.entries(generatedAssets)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([, value]) => (JSON.parse(value) as ProceduralCharacterPersona).specialty);
  return [...Object.values(COMPANIONS), ...Object.values(proceduralCharacters)].map((p) => p.specialty).concat(waiting);
}

/** Someone waiting in the pool, left there: for the one across the bar who may or may not be the prize. */
export function lookInPool(random: () => number = Math.random): ProceduralCharacterPersona | null {
  const waiting = ([3, 4, 5] as RandomBannerRarity[]).flatMap((rarity) => pooled(rarity));
  return waiting.length ? waiting[Math.floor(random() * waiting.length)][1] : null;
}

/** A companion of this rarity from the pool, removed from it; null if none is waiting. */
export async function takeFromPool(rarity: RandomBannerRarity): Promise<ProceduralCharacterPersona | null> {
  const [first] = pooled(rarity);
  if (!first) return null;
  const [key, persona] = first;
  useBoundStore.getState().dropGeneratedAssets(key);
  await deleteGeneratedAssets(key);
  return persona;
}

/** Whether the language model can be reached: set up for the app to start, or running. */
function canWrite(): boolean {
  const llm = useBoundStore.getState().engines.llm;
  return Boolean(llm && (!llm.problem || llm.state === 'external'));
}

async function make(rarity: RandomBannerRarity): Promise<void> {
  await waitForQuiet();
  // The source is set when she joins: random_banner or rotating_shop.
  const persona = await generateProceduralCharacter(rarity, 'random_banner', takenSpecialties());
  await recordAsset(`${PREFIX}${rarity}:${persona.characterId}`, JSON.stringify(persona));
}

export const companionPool: Producer = {
  group: 'Companions to meet',
  available: canWrite,
  missing: () =>
    ([3, 4, 5] as RandomBannerRarity[]).flatMap((rarity) =>
      Array.from({ length: Math.max(0, WANTED[rarity] - pooled(rarity).length) }, (_, i) => ({
        key: `${PREFIX}${rarity}:#${i}`,
        label: `A ★${rarity} companion`,
        run: () => make(rarity),
      })),
    ),
};
