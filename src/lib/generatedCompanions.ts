import { useBoundStore } from '../store/useBoundStore';
import type { CompanionInstance } from '../core/types/database';
import type { ProceduralCharacterPersona } from '../core/types/proceduralCharacter';
import { COMPANIONS } from '../data/companions';
import { queueMissingArt } from './artQueue';
import { generateProceduralCharacter } from './characterGenerator';
import { saveProceduralCharacter, upsertCompanion } from './db';
import type { RandomBannerRarity } from './randomBanner';
import { defaultRelationshipStats } from './relationship';
import { processStudio } from './studioQueue';

/** What the companions are already good at, so that a new one is good at something else. */
function existingSpecialties(): string[] {
  return [...Object.values(COMPANIONS), ...Object.values(useBoundStore.getState().proceduralCharacters)].map((p) => p.specialty);
}

/**
 * Has the model invent a companion of this rarity, and adds her to the
 * player's companions. Throws if the model can't be reached; nothing is added then.
 */
export async function adoptGeneratedCompanion(
  rarity: RandomBannerRarity,
  source: ProceduralCharacterPersona['source'],
): Promise<ProceduralCharacterPersona> {
  const persona = await generateProceduralCharacter(rarity, source, existingSpecialties());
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
