import { useBoundStore } from '../../store/useBoundStore';
import { favouriteOf } from '../../lib/favourite';
import { heroOptions, pickHero } from '../../lib/heroMedia';
import { resolvePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';

/** The companion the profile shows: the favourite, else one chosen before there were favourites, else the one in the chat. */
export function useHeroId(): string {
  const favourite = useBoundStore((s) => favouriteOf(s.companions)?.characterId);
  const chosen = useBoundStore((s) => s.settings.profile.hero.characterId);
  const active = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId ?? '');
  return favourite ?? chosen ?? active;
}

/** What can be shown of her, and what is chosen (or the best she has). */
export function useHeroChoices(characterId: string) {
  const art = useCompanionArt(characterId);
  const assets = useBoundStore((s) => s.generatedAssets);
  const wanted = useBoundStore((s) => s.settings.profile.hero.media);
  const options = heroOptions(art, assets, characterId);
  return { art, assets, options, choice: pickHero(wanted, options) };
}


/** The companions the player has. */
export function useOwnedCompanions(): { characterId: string; name: string }[] {
  const companions = useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  return Object.values(companions).map((c) => ({ characterId: c.characterId, name: resolvePersona(c.characterId, generated)?.displayName ?? c.characterId }));
}

