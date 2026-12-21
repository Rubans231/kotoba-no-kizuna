import { useBoundStore } from '../../store/useBoundStore';
import { COMPANIONS } from '../../data/companions';
import { STANDARD_BANNER } from '../../data/gachaBanner';
import type { SeasonEvent } from '../../data/calendar';
import { unlockEarnedAbilities } from '../abilityUnlocks';
import { saveProfile, upsertCompanion } from '../db';
import { pickCharacterOfRarity } from '../gacha';
import { addCopy } from '../collectionActions';
import { adoptGeneratedCompanion } from '../generatedCompanions';
import { defaultRelationshipStats } from '../relationship';
import { apply } from '../shopActions';
import { featuredNow } from '../chibi';
import { today } from '../today';
import { rewardGlyph, rewardItem } from './rewards';
import type { Reward } from './rewards';
import { SEASONAL_SHARDS } from './seasonal';

/** What a summon gave, for the player to read. */
export interface Claimed {
  reward: Reward;
  glyph: string;
  title: string;
  detail: string;
  /** A companion: who. */
  characterId?: string;
  rarity?: 3 | 4 | 5;
  duplicate?: boolean;
}

/** Gifts go to the companion in the chat, else the first one. */
function giftTarget(): string | null {
  const { activeCompanionId, companions } = useBoundStore.getState();
  if (activeCompanionId && companions[activeCompanionId]) return activeCompanionId;
  return Object.keys(companions)[0] ?? null;
}

async function claimItem(reward: Extract<Reward, { kind: 'item' }>): Promise<Claimed> {
  const item = rewardItem(reward.itemId);
  if (!item) throw new Error('This item no longer exists.');
  const base = { reward, glyph: rewardGlyph(reward), title: item.name };
  try {
    const target = item.effect.kind === 'gift' ? giftTarget() : null;
    const result = await apply(item.effect, target);
    return { ...base, detail: result };
  } catch {
    // No companion or no subject to use it on: money instead of nothing.
    useBoundStore.getState().addGems(30);
    return { ...base, detail: "Couldn't be used now (no companion or subject), so it became 30 gems." };
  }
}

/** A built-in companion, as the Standard Summon always gave: or her duplicate, for a refund. */
async function claimBuiltIn(rarity: 3 | 4 | 5): Promise<Claimed> {
  const store = useBoundStore.getState();
  // The five-star is the one the board features (src/lib/chibi.ts).
  const persona = rarity === 5 ? featuredNow(today()) : pickCharacterOfRarity(COMPANIONS, rarity);
  const owned = Object.values(store.companions).some((c) => c.characterId === persona.characterId);
  const shards = STANDARD_BANNER.shardRewards[persona.rarity];
  store.addShards(shards);
  const base = { glyph: rewardGlyph({ kind: 'companion', rarity }), title: persona.displayName, characterId: persona.characterId, rarity };
  if (owned) {
    const copies = addCopy(persona.characterId);
    return { ...base, reward: { kind: 'companion', rarity }, duplicate: true, detail: `Copy ${copies}: +1 skill point for her skill tree, +${shards} shards. Sell spares in the Collection.` };
  }
  const instance = {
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
  store.setCompanions([...Object.values(useBoundStore.getState().companions), instance]);
  await upsertCompanion(instance);
  unlockEarnedAbilities();
  return { ...base, reward: { kind: 'companion', rarity }, detail: `${persona.specialty}. +${shards} shards.` };
}

/** A companion made for the event, in its theme. */
async function claimThemed(rarity: 3 | 4 | 5, event: SeasonEvent): Promise<Claimed> {
  const persona = await adoptGeneratedCompanion(rarity, 'seasonal_banner', { name: event.name, tagline: event.tagline, outfit: event.outfit, scene: event.scene });
  useBoundStore.getState().addShards(SEASONAL_SHARDS[rarity]);
  return {
    reward: { kind: 'companion', rarity },
    glyph: rewardGlyph({ kind: 'companion', rarity }),
    title: persona.displayName,
    detail: `${persona.specialty}. Made for ${event.name}. Review her design in the Studio. +${SEASONAL_SHARDS[rarity]} shards.`,
    characterId: persona.characterId,
    rarity,
  };
}

/**
 * Gives a reward. On the seasonal banner (`event`) a companion is made for
 * the event; on the board she is a built-in one. Saves the profile.
 * Throws, giving nothing, if a companion can't be made.
 */
export async function claimReward(reward: Reward, event?: SeasonEvent): Promise<Claimed> {
  const store = useBoundStore.getState();
  let claimed: Claimed;
  try {
    switch (reward.kind) {
      case 'companion':
        claimed = event ? await claimThemed(reward.rarity, event) : await claimBuiltIn(reward.rarity);
        break;
      case 'item':
        claimed = await claimItem(reward);
        if (event) store.addShards(SEASONAL_SHARDS.item);
        break;
      case 'gems':
        store.addGems(reward.amount);
        claimed = { reward, glyph: rewardGlyph(reward), title: `${reward.amount} gems`, detail: 'Added to your gems.' };
        break;
      case 'shards':
        store.addShards(reward.amount);
        claimed = { reward, glyph: rewardGlyph(reward), title: `${reward.amount} shards`, detail: 'Added to your shards.' };
        break;
      case 'freeRoll':
        claimed = { reward, glyph: rewardGlyph(reward), title: 'A free roll', detail: 'The next roll costs nothing.' };
        break;
    }
  } finally {
    const { profile } = useBoundStore.getState();
    if (profile) await saveProfile(profile);
  }
  return claimed;
}
