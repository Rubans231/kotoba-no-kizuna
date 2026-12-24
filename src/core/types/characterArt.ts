/**
 * Which identity source produced an image. Ranked none < prompt < ipadapter
 * < lora: art made before a better source existed is "provisional" and gets
 * regenerated.
 *  - prompt:    text description only (visualDesignPrompt)
 *  - ipadapter: her reference images via IP-Adapter (the default)
 *  - lora:      her trained character LoRA (experimental, off by default)
 */
export type ArtSource = 'none' | 'prompt' | 'ipadapter' | 'lora';

const SOURCE_RANK: Record<ArtSource, number> = { none: 0, prompt: 1, ipadapter: 2, lora: 3 };

export function artSourceRank(source: ArtSource): number {
  return SOURCE_RANK[source] ?? 0;
}

export interface CharacterArt {
  characterId: string;
  baseImagePath: string | null;
  bannerImagePath: string | null;
  /** Gacha reveal art, generated when she's pulled. */
  splashImagePath: string | null;
  splashSource: ArtSource;
  /** Scene behind her in chat (no characters in frame). */
  chatBackgroundImagePath: string | null;
  /** Transparent, trimmed PNG of the character, layered over the scene PNGtuber-style. */
  spriteImagePath: string | null;
  spriteSource: ArtSource;
  generatedAt: string;
}

export function emptyCharacterArt(characterId: string): CharacterArt {
  return {
    characterId,
    baseImagePath: null,
    bannerImagePath: null,
    splashImagePath: null,
    splashSource: 'none',
    chatBackgroundImagePath: null,
    spriteImagePath: null,
    spriteSource: 'none',
    generatedAt: new Date().toISOString(),
  };
}
