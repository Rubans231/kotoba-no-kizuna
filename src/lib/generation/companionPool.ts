import { isWanted } from '../gender';
import { useBoundStore } from '../../store/useBoundStore';
import type { ProceduralCharacterPersona } from '../../core/types/proceduralCharacter';
import { COMPANIONS } from '../../data/companions';
import { generateProceduralCharacter } from '../characterGenerator';
import { deleteGeneratedAssets } from '../db';
import type { RandomBannerRarity } from '../randomBanner';
import { canDraw, recordAsset, waitToDraw } from './assets';
import { generateSplash, generateSprite } from '../characterArt';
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
    .map(([key, value]): [string, ProceduralCharacterPersona] => [key, JSON.parse(value) as ProceduralCharacterPersona])
    // Who the player no longer wants stays there unseen: they may change their mind.
    .filter(([, persona]) => isWanted(persona, useBoundStore.getState().settings.maleShare));
}

/** What every companion is good at, also those waiting in the pool, so that a new one is good at something else. */
export function takenSpecialties(): string[] {
  const { proceduralCharacters, generatedAssets } = useBoundStore.getState();
  const waiting = Object.entries(generatedAssets)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([, value]) => (JSON.parse(value) as ProceduralCharacterPersona).specialty);
  return [...Object.values(COMPANIONS), ...Object.values(proceduralCharacters)].map((p) => p.specialty).concat(waiting);
}

/** Everyone waiting in the pool. */
export function pooledPersonas(): ProceduralCharacterPersona[] {
  return ([3, 4, 5] as RandomBannerRarity[]).flatMap((rarity) => pooled(rarity).map(([, persona]) => persona));
}

/**
 * Whoever waits in the pool is the one across the bar in the Random banner's
 * duel, whether she is won or not: she is drawn ahead (her sprite, kept under
 * her ID, so it carries over if she joins), then her splash art, which is there
 * the moment she is won; and gets her faces and lip-sync like everyone else
 * (expressionFrames).
 */
export const poolArt: Producer = {
  group: 'Someone at the bar',
  available: canDraw,
  missing: () =>
    pooledPersonas().flatMap((persona) => {
      const art = useBoundStore.getState().characterArt[persona.characterId];
      const draw = (what: string, make: (persona: ProceduralCharacterPersona) => Promise<void>) => ({
        key: `pool${what}:${persona.characterId}`,
        label: `${persona.displayName}, waiting at the bar${what === 'splash' ? ': splash art' : ''}`,
        run: async () => {
          await waitToDraw();
          await make(persona);
        },
      });
      // The splash art is drawn after the sprite: it shows the same person.
      if (!art?.spriteImagePath) return [draw('sprite', generateSprite)];
      return art.splashImagePath ? [] : [draw('splash', generateSplash)];
    }),
};

/** Someone waiting in the pool, left there: for the one across the bar who may or may not be the prize. */
export function lookInPool(random: () => number = Math.random): ProceduralCharacterPersona | null {
  const waiting = ([3, 4, 5] as RandomBannerRarity[]).flatMap((rarity) => pooled(rarity));
  return waiting.length ? waiting[Math.floor(random() * waiting.length)][1] : null;
}

/** Who of this rarity would come from the pool now, left in it. */
export function peekPool(rarity: RandomBannerRarity): ProceduralCharacterPersona | null {
  return pooled(rarity)[0]?.[1] ?? null;
}

/** A companion of this rarity from the pool (this one, if she's there), removed from it; null if none is waiting. */
export async function takeFromPool(rarity: RandomBannerRarity, characterId?: string): Promise<ProceduralCharacterPersona | null> {
  const all = pooled(rarity);
  const first = all.find(([, persona]) => persona.characterId === characterId) ?? all[0];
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
