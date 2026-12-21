import { useBoundStore } from '../store/useBoundStore';
import { artSrc } from './artUrl';
import { bannerArtKey } from './generation/bannerArt';

/** The generated background of an event's banner, or undefined until it is drawn. */
export function useBannerArt(eventId: string): string | undefined {
  const path = useBoundStore((s) => s.generatedAssets[bannerArtKey(eventId)]);
  return artSrc(path) ?? undefined;
}
