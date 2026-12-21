import { useBoundStore } from '../store/useBoundStore';
import type { ShopEffect } from '../data/shop';
import { unlockEarnedAbilities } from './abilityUnlocks';
import { loadShopPurchases, recordShopPurchase, saveProfile, upsertCompanion } from './db';
import { adoptGeneratedCompanion } from './generatedCompanions';
import { resolvePersona } from './personaResolver';
import { isRandomRosterFull, RANDOM_BANNER_CONFIG } from './randomBanner';
import type { Offer } from './shop';
import { dailyOffers, inStock, monthlyOffers, monthOf, purchaseKey } from './shop';
import { addExtraNew } from './studyActions';
import { activeSubject } from './subjectActions';
import { today } from './today';

/** What the shop sells now: today's offers and this month's. */
export function currentOffers(): { daily: Offer[]; monthly: Offer[] } {
  const day = today();
  return { daily: dailyOffers(day), monthly: monthlyOffers(monthOf(day)) };
}

/** Loads what was bought today and this month. Call when the shop opens: a new day can start while the app is open. */
export async function refreshShop(): Promise<void> {
  const day = today();
  useBoundStore.getState().setShopPurchases(await loadShopPurchases([`day:${day}`, `month:${monthOf(day)}`]));
}

const nameOf = (instanceId: string): string => {
  const { companions, proceduralCharacters } = useBoundStore.getState();
  return resolvePersona(companions[instanceId]?.characterId ?? '', proceduralCharacters)?.displayName ?? 'your companion';
};

/** Why this can't be bought now, or null if it can. `giftTo`: the companion a gift is for. */
export function whyNot(offer: Offer, giftTo: string | null): string | null {
  const { profile, companions, proceduralCharacters, shopPurchases } = useBoundStore.getState();
  if (inStock(offer, shopPurchases) === 0) return offer.period.startsWith('day:') ? 'Sold out until tomorrow' : 'Sold out until next month';
  const { currency, amount } = offer.price;
  if ((profile?.[currency] ?? 0) < amount) return `Not enough ${currency}`;
  const { effect } = offer.item;
  if (effect.kind === 'gift' && !(giftTo && companions[giftTo])) return 'Choose who it is for';
  if (effect.kind === 'giftAll' && Object.keys(companions).length === 0) return 'You have no companions yet';
  if (effect.kind === 'extraNew' && !activeSubject()) return 'Choose a subject first';
  if (effect.kind === 'companion' && isRandomRosterFull(companions, proceduralCharacters)) {
    return `The generated roster is full (${RANDOM_BANNER_CONFIG.rosterCap}); make room in the Random banner`;
  }
  return null;
}

function give(instanceId: string, effect: Extract<ShopEffect, { kind: 'gift' | 'giftAll' }>): void {
  const store = useBoundStore.getState();
  store.updateAffection(instanceId, effect.xp);
  store.updateRelationshipStats(instanceId, effect.stats);
  const instance = useBoundStore.getState().companions[instanceId];
  if (instance) void upsertCompanion(instance);
}

/** Does what the item does. Returns what happened, for the player. */
export async function apply(effect: ShopEffect, giftTo: string | null): Promise<string> {
  const store = useBoundStore.getState();
  switch (effect.kind) {
    case 'gift':
      if (!giftTo) throw new Error('Choose who it is for.');
      give(giftTo, effect);
      unlockEarnedAbilities();
      return `${nameOf(giftTo)} was delighted.`;
    case 'giftAll':
      for (const instanceId of Object.keys(store.companions)) give(instanceId, effect);
      unlockEarnedAbilities();
      return 'Every companion was delighted.';
    case 'extraNew': {
      const subject = activeSubject();
      if (!subject) throw new Error('Choose a subject first.');
      addExtraNew(subject.deckId, effect.cards);
      return `${effect.cards} more new cards today in ${subject.name}.`;
    }
    case 'currency':
      if (effect.currency === 'gems') store.addGems(effect.amount);
      else store.addShards(effect.amount);
      return `+${effect.amount} ${effect.currency}.`;
    case 'companion': {
      const persona = await adoptGeneratedCompanion(effect.rarity, 'rotating_shop');
      return `${persona.displayName} (★${effect.rarity}) joined you. Review the design in the Studio.`;
    }
  }
}

/** Buys an offer: pays, does what it does, and counts it. Throws, with the price returned, if it fails. */
export async function buy(offer: Offer, giftTo: string | null): Promise<string> {
  const problem = whyNot(offer, giftTo);
  if (problem) throw new Error(`${problem}.`);
  const store = useBoundStore.getState();
  const { currency, amount } = offer.price;
  const paid = currency === 'gems' ? store.spendGems(amount) : store.spendShards(amount);
  if (!paid) throw new Error(`Not enough ${currency}.`);
  let result: string;
  try {
    result = await apply(offer.item.effect, giftTo);
  } catch (err) {
    // The model can't be reached, for one: the player keeps the money.
    if (currency === 'gems') store.addGems(amount);
    else store.addShards(amount);
    throw err;
  } finally {
    const { profile } = useBoundStore.getState();
    if (profile) await saveProfile(profile);
  }
  store.countShopPurchase(purchaseKey(offer));
  await recordShopPurchase(offer.period, offer.item.id);
  return result;
}
