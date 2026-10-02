/**
 * Which identity source produced an image. Ranked none < prompt < ipadapter
 * < lora: a character has no LoRA until her training finishes, so art made
 * earlier is "provisional" and gets regenerated once a better source exists.
 *  - prompt:    text description only (visualDesignPrompt)
 *  - ipadapter: her base reference image via the single_ipa workflow
 *  - lora:      her trained character LoRA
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
