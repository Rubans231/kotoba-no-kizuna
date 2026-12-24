import { useBoundStore } from '../store/useBoundStore';
import type { CompanionInstance } from '../core/types/database';
import { ABILITY_DEFINITIONS } from '../data/abilities';
import { saveProfile } from './db';
import { notify } from './notify';
import { overallBondLevel } from './relationship';

/**
 * Returns the abilityIds that are now eligible to unlock (character owned,
 * bond level requirement met) but aren't in alreadyUnlocked yet.
 */
function checkForNewUnlocks(
  companions: Record<string, CompanionInstance>,
  alreadyUnlocked: string[],
): string[] {
  const unlockedSet = new Set(alreadyUnlocked);
  const ownedByCharacterId = new Map<string, CompanionInstance>();
  for (const instance of Object.values(companions)) {
    ownedByCharacterId.set(instance.characterId, instance);
  }

  const newlyUnlocked: string[] = [];
  for (const def of ABILITY_DEFINITIONS) {
    if (unlockedSet.has(def.abilityId)) continue;
    const owned = ownedByCharacterId.get(def.characterId);
    if (!owned) continue;
    if (overallBondLevel(owned.relationshipStats) >= def.requiredBondLevel) {
      newlyUnlocked.push(def.abilityId);
    }
  }
  return newlyUnlocked;
}

/** Call whenever a bond grew or a companion joined. */
export function unlockEarnedAbilities(): void {
  const store = useBoundStore.getState();
  if (!store.profile) return;
  const unlocked = checkForNewUnlocks(store.companions, store.profile.unlockedAbilities);
  if (unlocked.length === 0) return;
  for (const abilityId of unlocked) {
    store.unlockAbility(abilityId);
    notify({
      id: `ability:${abilityId}`,
      kind: 'reward',
      title: `Ability unlocked: ${ABILITY_DEFINITIONS.find((def) => def.abilityId === abilityId)?.name}`,
      action: { label: 'Look', run: () => store.setActiveTab('abilities') },
    });
  }
  store.setHasUnseenAbilityUnlock(true);
  const { profile } = useBoundStore.getState();
  if (profile) void saveProfile(profile);
}
