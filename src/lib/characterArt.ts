import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { ArtSource, CharacterArt } from '../core/types/characterArt';
import { emptyCharacterArt } from '../core/types/characterArt';
import type { LoraPipelineState } from '../core/types/loraPipeline';
import { loraNameFromPath } from './loraPipeline';
import { upsertCharacterArt } from './db';

// All multiples of 64, ~1 megapixel - the same budget as the workflows' default 896x1152.
export const SCENE_SIZE = { width: 1344, height: 768 } as const; // wide: chat backdrop
export const SPRITE_SIZE = { width: 896, height: 1152 } as const; // portrait: layered character
export const SPLASH_SIZE = { width: 832, height: 1216 } as const; // tall: gacha reveal

/** Same strength the pipeline's own LoRA verification image uses. */
const CHARACTER_LORA_WEIGHT = 0.8;

const BASE_NEGATIVE = 'lowres, blurry, bad anatomy, extra limbs, watermark, signature, text, jpeg artifacts';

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
  kind: 't2i_base' | 'single_ipa';
  referenceImagePaths: string[];
  lora: { name: string; weight: number } | null;
  /** The part of the prompt that says *who* she is. */
  subject: string;
}

/**
 * Best identity source available for a character at this moment:
 *   LoRA (trained)  >  IPAdapter on her base reference image  >  text only.
 *
 * A freshly pulled character has no LoRA yet (training only starts for
 * characters you own, and takes hours), so her first art is drawn from the
 * lower tiers and replaced once training finishes - see artQueue.ts.
 */
export function resolveArtIdentity(persona: CompanionPersona, pipeline: LoraPipelineState | undefined): ArtIdentity {
  if (pipeline?.loraPath) {
    return {
      source: 'lora',
      kind: 't2i_base',
      referenceImagePaths: [],
      lora: { name: loraNameFromPath(pipeline.loraPath), weight: CHARACTER_LORA_WEIGHT },
      // Mirrors the training captions (trigger + visual tags) - style tokens
      // would fight the LoRA, so none are added here.
      subject: `${pipeline.triggerWord}, 1girl, solo, ${persona.visualTags}`,
    };
  }
  if (pipeline?.baseImagePath) {
    return {
      source: 'ipadapter',
      kind: 'single_ipa',
      referenceImagePaths: [pipeline.baseImagePath],
      lora: null,
      subject: persona.visualDesignPrompt,
    };
  }
  return { source: 'prompt', kind: 't2i_base', referenceImagePaths: [], lora: null, subject: persona.visualDesignPrompt };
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

async function render(args: {
  kind: string;
  positive: string;
  negative: string;
  references?: string[];
  lora?: ArtIdentity['lora'];
  size: { width: number; height: number };
  cutout?: boolean;
}): Promise<string> {
  return invoke<string>('generate_character_image', {
    kind: args.kind,
    positivePrompt: args.positive,
    negativePrompt: args.negative,
    referenceImagePaths: args.references ?? [],
    inputImagePath: null,
    loraName: args.lora?.name ?? null,
    loraWeight: args.lora?.weight ?? null,
    width: args.size.width,
    height: args.size.height,
    cutout: args.cutout ?? false,
  });
}

/** Merge a change into the character's art row (store + SQLite). Jobs run one at a time, so read-modify-write is safe. */
function commitArt(characterId: string, patch: Partial<CharacterArt>): void {
  const store = useBoundStore.getState();
  const next: CharacterArt = { ...(store.characterArt[characterId] ?? emptyCharacterArt(characterId)), ...patch };
  store.upsertCharacterArtInStore(next);
  void upsertCharacterArt(next);
}

function pipelineFor(characterId: string): LoraPipelineState | undefined {
  return useBoundStore.getState().loraPipelineStates[characterId];
}

/** The scene behind her in chat. No character, so no identity source - generated once. */
export async function generateChatScene(persona: CompanionPersona): Promise<void> {
  log('info', `${persona.displayName}: painting chat scene...`);
  const path = await render({
    kind: 't2i_base',
    positive: buildScenePrompt(persona),
    negative: SCENE_NEGATIVE,
    size: SCENE_SIZE,
  });
  commitArt(persona.characterId, { chatBackgroundImagePath: path });
  log('success', `${persona.displayName}: chat scene ready`);
}

/** The transparent character layered over the scene. Re-rolls when SAM2 can't find her in the render. */
export async function generateSprite(persona: CompanionPersona): Promise<void> {
  const identity = resolveArtIdentity(persona, pipelineFor(persona.characterId));
  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    log('info', `${persona.displayName}: drawing chat sprite (${identity.source}, attempt ${attempt}/${MAX_ATTEMPTS})...`);
    try {
      const path = await render({
        kind: identity.kind,
        positive: buildSpritePrompt(identity),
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

/** The gacha reveal art. */
export async function generateSplash(persona: CompanionPersona): Promise<void> {
  const identity = resolveArtIdentity(persona, pipelineFor(persona.characterId));
  log('info', `${persona.displayName}: painting splash art (${identity.source})...`);
  const path = await render({
    kind: identity.kind,
    positive: buildSplashPrompt(persona, identity),
    negative: SPLASH_NEGATIVE,
    references: identity.referenceImagePaths,
    lora: identity.lora,
    size: SPLASH_SIZE,
  });
  commitArt(persona.characterId, { splashImagePath: path, splashSource: identity.source });
  log('success', `${persona.displayName}: splash art ready (${identity.source})`);
}
