export type CharacterImageKind = 'design' | 'view' | 'training' | 'scene' | 'sprite' | 'splash' | 'lora_test';

/** One generated image. Kept for good, whether or not it is still in use. */
export interface CharacterImage {
  path: string;
  characterId: string;
  kind: CharacterImageKind;
  prompt: string;
  createdAt: string;
}
