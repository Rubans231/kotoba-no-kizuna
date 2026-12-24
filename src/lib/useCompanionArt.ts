import { useBoundStore } from '../store/useBoundStore';
import { builtInArt } from '../data/companionArt';
import type { CompanionArtUrls } from '../data/companionArt';
import { artSrc } from './artUrl';

/** A companion's pictures: the ones that ship with the app, else the generated ones. */
export function useCompanionArt(characterId: string): CompanionArtUrls {
  const art = useBoundStore((s) => s.characterArt[characterId]);
  const design = useBoundStore((s) => s.studioStates[characterId]);
  const face = design?.trainingSetPaths.find((image) => image.framing === 'close_up')?.path;
  return (
    builtInArt(characterId) ?? {
      splash: artSrc(art?.splashImagePath),
      sprite: artSrc(art?.spriteImagePath),
      scene: artSrc(art?.chatBackgroundImagePath),
      avatar: artSrc(face ?? design?.baseImagePath),
    }
  );
}
