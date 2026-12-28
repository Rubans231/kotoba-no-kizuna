import { soloTags } from './gender';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { ArtSource, CharacterArt } from '../core/types/characterArt';
import { emptyCharacterArt } from '../core/types/characterArt';
import type { StudioState } from '../core/types/studio';
import { lookOf, referenceImages } from './studioState';
import { BASE_NEGATIVE, loraNameFromPath, referenceWorkflow, renderImage } from './renderImage';
import { upsertCharacterArt } from './db';

// All multiples of 64, ~1 megapixel - the same budget as the workflows' default 896x1152.
export const SCENE_SIZE = { width: 1344, height: 768 } as const; // wide: chat backdrop
export const SPRITE_SIZE = { width: 896, height: 1152 } as const; // portrait: layered character
export const SPLASH_SIZE = { width: 832, height: 1216 } as const; // tall: gacha reveal

/** Same strength the LoRA verification image uses (loraTraining.ts). */
const CHARACTER_LORA_WEIGHT = 0.8;

/**
 * Sprites are cut out in Rust with SAM2 (src-tauri/src/ai/cutout.rs), which
 * copes with any background. A plain one is still worth asking for: it gives
 * the cleanest edges and lets held props be recovered. The exact shade
 * doesn't matter, and matching clothes are safe.
 */
export const SPRITE_BACKGROUND_PROMPT = 'simple background, green background, flat color';

/** Prefix of the backend's "this image didn't cut out" errors - CUTOUT_FAILED in cutout.rs. Other errors aren't worth a re-roll. */
const CUTOUT_FAILED = "Couldn't isolate the character";

function log(level: 'info' | 'success' | 'error', message: string): void {
  useBoundStore.getState().addLog(level, message);
}

// ---------------------------------------------------------------------------
// Identity: how faithfully we can draw this character right now
// ---------------------------------------------------------------------------

export interface ArtIdentity {
  source: Exclude<ArtSource, 'none'>;
  kind: 't2i_base' | 'single_ipa' | 'four_ipa';
  referenceImagePaths: string[];
  lora: { name: string; weight: number } | null;
  /** The part of the prompt that says *who* she is. */
  subject: string;
}

/**
 * Best identity source available for a character at this moment:
 *   LoRA (trained, if the experiment is on)  >  reference images  >  text only.
 *
 * Her art is only drawn once the player has approved her training images (see
 * artQueue.ts), so in practice there are always references.
 */
export function resolveArtIdentity(
  persona: CompanionPersona,
  studio: StudioState | undefined,
  loraEnabled: boolean,
): ArtIdentity {
  const look = lookOf(persona, studio);
  if (loraEnabled && studio?.loraPath) {
    return {
      source: 'lora',
      kind: 't2i_base',
      referenceImagePaths: [],
      lora: { name: loraNameFromPath(studio.loraPath), weight: CHARACTER_LORA_WEIGHT },
      // Mirrors the training captions (trigger + visual tags) - style tokens
      // would fight the LoRA, so none are added here.
      subject: `${studio.triggerWord}, ${soloTags(look.tags)}`,
    };
  }
  const references = studio ? referenceImages(studio) : [];
  if (references.length > 0) {
    return {
      source: 'ipadapter',
      kind: referenceWorkflow(references),
      referenceImagePaths: references,
      lora: null,
      subject: look.prompt,
    };
  }
  return { source: 'prompt', kind: 't2i_base', referenceImagePaths: [], lora: null, subject: look.prompt };
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

export function buildScenePrompt(persona: CompanionPersona): string {
  const mood =
    persona.backgroundStyle === 'splash'
      ? 'dynamic composition, dramatic lighting, vivid colors'
      : 'soft ambient lighting, calm atmosphere';
  return `${persona.backgroundScenePrompt}, scenery, no humans, wide shot, ${mood}`;
}

const SCENE_NEGATIVE = `${BASE_NEGATIVE}, 1girl, 1boy, solo, person, character, face, hands`;

export function buildSpritePrompt(identity: ArtIdentity): string {
  return `${identity.subject}, upper body, standing, looking at viewer, neutral expression, closed mouth, ${SPRITE_BACKGROUND_PROMPT}`;
}

const SPRITE_NEGATIVE = `${BASE_NEGATIVE}, scenery, gradient background, shadow on background, border, frame, cropped head`;

/** The persona's scene prompt is written for a character-free backdrop; drop those clauses so it can sit behind a character. */
function sceneEssence(scenePrompt: string): string {
  return scenePrompt
    .split(',')
    .map((part) => part.trim().replace(/\.$/, ''))
    .filter((part) => part && !/no characters in frame|background art only/i.test(part))
    .join(', ');
}

export function buildSplashPrompt(persona: CompanionPersona, identity: ArtIdentity): string {
  const flair =
    persona.rarity >= 5
      ? 'dramatic lighting, light particles, glowing aura, cinematic composition, depth of field'
      : persona.rarity >= 4
        ? 'dramatic lighting, dynamic composition, depth of field'
        : 'dynamic composition, vibrant colors';
  return `${identity.subject}, full body, dynamic pose, dynamic angle, looking at viewer, ${sceneEssence(persona.backgroundScenePrompt)}, ${flair}`;
}

const SPLASH_NEGATIVE = `${BASE_NEGATIVE}, multiple girls, cropped, out of frame`;

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

/** Merge a change into the character's art row (store + SQLite). Jobs run one at a time, so read-modify-write is safe. */
function commitArt(characterId: string, patch: Partial<CharacterArt>): void {
  const store = useBoundStore.getState();
  const next: CharacterArt = { ...(store.characterArt[characterId] ?? emptyCharacterArt(characterId)), ...patch };
  store.upsertCharacterArtInStore(next);
  void upsertCharacterArt(next);
}

/** Has her sprite and splash art redrawn by the next queueMissingArt; until then the old ones stay. */
export function markArtOutdated(characterId: string): void {
  if (useBoundStore.getState().characterArt[characterId]) {
    commitArt(characterId, { spriteSource: 'none', splashSource: 'none' });
  }
}

function identityOf(persona: CompanionPersona): ArtIdentity {
  const { studioStates, settings } = useBoundStore.getState();
  return resolveArtIdentity(persona, studioStates[persona.characterId], settings.loraEnabled);
}

/** What a picture of her is drawn after: her approved images, else the sprite she already has (`own`: the file of one that came with the app), so that it is the same person. */
function likeness(persona: CompanionPersona, identity: ArtIdentity, own?: string) {
  const sprite = useBoundStore.getState().characterArt[persona.characterId]?.spriteImagePath ?? own;
  const references = identity.referenceImagePaths.length ? identity.referenceImagePaths : sprite ? [sprite] : [];
  const kind = identity.lora || references.length === 0 ? ('t2i_base' as const) : referenceWorkflow(references);
  return { references, kind };
}

/** The scene behind her in chat. No character, so no identity source - generated once. */
export async function generateChatScene(persona: CompanionPersona): Promise<void> {
  log('info', `${persona.displayName}: painting chat scene...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'scene',
    background: true,
    kind: 't2i_base',
    prompt: buildScenePrompt(persona),
    negative: SCENE_NEGATIVE,
    size: SCENE_SIZE,
  });
  commitArt(persona.characterId, { chatBackgroundImagePath: path });
  log('success', `${persona.displayName}: chat scene ready`);
}

/** The transparent character layered over the scene. Re-rolls when SAM2 can't find her in the render. `change`: what the player wants otherwise. */
export async function generateSprite(persona: CompanionPersona, change = ''): Promise<void> {
  const identity = identityOf(persona);
  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    log('info', `${persona.displayName}: drawing chat sprite (${identity.source}, attempt ${attempt}/${MAX_ATTEMPTS})...`);
    try {
      const path = await renderImage({
        characterId: persona.characterId,
        purpose: 'sprite',
        background: true,
        kind: identity.kind,
        prompt: [change, buildSpritePrompt(identity)].filter(Boolean).join(', '),
        negative: SPRITE_NEGATIVE,
        references: identity.referenceImagePaths,
        lora: identity.lora,
        size: SPRITE_SIZE,
        cutout: true,
      });
      commitArt(persona.characterId, { spriteImagePath: path, spriteSource: identity.source });
      log('success', `${persona.displayName}: chat sprite ready (${identity.source})`);
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.startsWith(CUTOUT_FAILED) || attempt === MAX_ATTEMPTS) throw err;
      log('info', `${persona.displayName}: sprite didn't cut out (${message}) - re-rolling`);
    }
  }
}

/**
 * Her in a pose of the drinking duel (tipsy, drunk, passed out) or of a
 * story, drawn from her references (or her sprite) so she stays herself, with
 * the pose free to change. Cut out like her sprite. `framing`: how much of her.
 */
export async function generatePose(persona: CompanionPersona, pose: string, { framing = 'upper body', own }: { framing?: string; own?: string } = {}): Promise<string> {
  const identity = identityOf(persona);
  const { references, kind } = likeness(persona, identity, own);
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      return await renderImage({
        characterId: persona.characterId,
        purpose: 'sprite',
        background: true,
        kind,
        prompt: `${identity.subject}, ${framing}, ${pose}, ${SPRITE_BACKGROUND_PROMPT}`,
        negative: SPRITE_NEGATIVE,
        references: kind === 't2i_base' ? [] : references,
        lora: identity.lora,
        size: SPRITE_SIZE,
        cutout: true,
        // Her look from the references, her pose from the prompt.
        referenceStrength: 0.55,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!message.startsWith(CUTOUT_FAILED) || attempt === MAX_ATTEMPTS) throw err;
    }
  }
}

/** The gacha reveal art. */
export async function generateSplash(persona: CompanionPersona): Promise<void> {
  const identity = identityOf(persona);
  const { references, kind } = likeness(persona, identity);
  log('info', `${persona.displayName}: painting splash art (${identity.source})...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'splash',
    background: true,
    kind,
    prompt: buildSplashPrompt(persona, identity),
    negative: SPLASH_NEGATIVE,
    references,
    lora: identity.lora,
    size: SPLASH_SIZE,
  });
  commitArt(persona.characterId, { splashImagePath: path, splashSource: identity.source });
  log('success', `${persona.displayName}: splash art ready (${identity.source})`);
}
