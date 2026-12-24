import { useBoundStore } from '../store/useBoundStore';
import type { CompanionInstance } from '../core/types/database';
import type { ProceduralCharacterPersona } from '../core/types/proceduralCharacter';
import { queueMissingArt } from './artQueue';
import { generateProceduralCharacter } from './characterGenerator';
import type { CharacterTheme } from './characterGenerator';
import { saveProceduralCharacter, upsertCompanion } from './db';
import { takeFromPool, takenSpecialties } from './generation/companionPool';
import { requestGeneration } from './generation/queue';
import type { RandomBannerRarity } from './randomBanner';
import { defaultRelationshipStats } from './relationship';
import { processStudio } from './studioQueue';

/**
 * Adds a new companion of this rarity to the player's: one made ahead if one
 * is waiting (src/lib/generation/companionPool.ts), else one the model
 * invents now. Throws if the model can't be reached; nothing is added then.
 */
export async function adoptGeneratedCompanion(
  rarity: RandomBannerRarity,
  source: ProceduralCharacterPersona['source'],
  /** Made for an event: always invented now, since the ones made ahead are not in its theme. */
  theme?: CharacterTheme,
  /** The one who sat across the bar, if she is still waiting. */
  characterId?: string,
): Promise<ProceduralCharacterPersona> {
  const waiting = theme ? null : await takeFromPool(rarity, characterId);
  const persona = waiting ? { ...waiting, source, generatedAt: new Date().toISOString() } : await generateProceduralCharacter(rarity, source, takenSpecialties(), theme);
  // Another to take her place.
  requestGeneration();
  const { addProceduralCharacter, setCompanions } = useBoundStore.getState();
  addProceduralCharacter(persona);
  await saveProceduralCharacter(persona);

  const instance: CompanionInstance = {
    instanceId: `inst_${persona.characterId}`,
    characterId: persona.characterId,
    affectionLevel: 1,
    affectionXp: 0,
    relationshipStats: defaultRelationshipStats(),
    currentOutfitId: 'default',
    isFavorite: false,
    unlockedVoiceLines: [],
    updatedAt: new Date().toISOString(),
  };
  setCompanions(Object.values({ ...useBoundStore.getState().companions, [instance.instanceId]: instance }));
  await upsertCompanion(instance);
  // Draw her design for the player to review, and her chat scene. Her other
  // art follows once she is approved.
  void processStudio();
  queueMissingArt(persona.characterId);
  return persona;
}
