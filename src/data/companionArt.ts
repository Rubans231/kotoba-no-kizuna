/**
 * Art that ships with the app for the built-in companions, in
 * public/characters/. They look the same for everyone and never need ComfyUI.
 */
export interface CompanionArtUrls {
  /** Tall gacha reveal. */
  splash: string | null;
  /** Transparent, over the chat scene. */
  sprite: string | null;
  /** Behind the chat. */
  scene: string | null;
  /** Square, face only. */
  avatar: string | null;
}

const BUILT_IN = ['aoi_grammar', 'rin_slang', 'sora_news', 'yui_kanji'];

export function builtInArt(characterId: string): CompanionArtUrls | null {
  if (!BUILT_IN.includes(characterId)) return null;
  const file = (name: string) => `/characters/${characterId}/${name}.webp`;
  return { splash: file('splash'), sprite: file('sprite'), scene: file('scene'), avatar: file('avatar') };
}

export const HEADMASTER_ART = {
  sprite: '/characters/headmaster/sprite.webp',
  scene: '/characters/headmaster/scene.webp',
  avatar: '/characters/headmaster/avatar.webp',
};

export function hasBuiltInArt(characterId: string): boolean {
  return BUILT_IN.includes(characterId);
}
