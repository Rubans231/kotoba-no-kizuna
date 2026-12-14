import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona } from '../core/types/companion';
import type { ArtSource, CharacterArt } from '../core/types/characterArt';
import { emptyCharacterArt } from '../core/types/characterArt';
import type { LoraPipelineState, TrainingSetImage } from '../core/types/loraPipeline';
import { BASE_NEGATIVE, loraNameFromPath, referenceWorkflow, renderImage } from './renderImage';
import { upsertCharacterArt } from './db';

// All multiples of 64, ~1 megapixel - the same budget as the workflows' default 896x1152.
export const SCENE_SIZE = { width: 1344, height: 768 } as const; // wide: chat backdrop
export const SPRITE_SIZE = { width: 896, height: 1152 } as const; // portrait: layered character
export const SPLASH_SIZE = { width: 832, height: 1216 } as const; // tall: gacha reveal

/** Same strength the pipeline's own LoRA verification image uses. */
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
 * The images that show what she looks like, most important first: her full
 * reference portrait, the front view, then a face and an upper-body picture
 * from the training images. Four is the most the workflow takes.
 */
export function referenceImages(pipeline: LoraPipelineState): string[] {
  const firstWith = (framing: TrainingSetImage['framing']) =>
    pipeline.trainingSetPaths.find((image) => image.framing === framing)?.path;
  return [pipeline.baseImagePath, pipeline.viewProfilePaths[0], firstWith('close_up'), firstWith('upper_body')].filter(
    (path): path is string => Boolean(path),
  );
}

/**
 * Best identity source available for a character at this moment:
 *   LoRA (trained, if the experiment is on)  >  reference images  >  text only.
 *
 * A freshly pulled character has neither yet, so her first art is drawn from
 * text and replaced later - see artQueue.ts.
 */
export function resolveArtIdentity(
  persona: CompanionPersona,
  pipeline: LoraPipelineState | undefined,
  loraEnabled: boolean,
): ArtIdentity {
  if (loraEnabled && pipeline?.loraPath) {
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
  const references = pipeline ? referenceImages(pipeline) : [];
  if (references.length > 0) {
    return {
      source: 'ipadapter',
      kind: referenceWorkflow(references),
      referenceImagePaths: references,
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

/** Merge a change into the character's art row (store + SQLite). Jobs run one at a time, so read-modify-write is safe. */
function commitArt(characterId: string, patch: Partial<CharacterArt>): void {
  const store = useBoundStore.getState();
  const next: CharacterArt = { ...(store.characterArt[characterId] ?? emptyCharacterArt(characterId)), ...patch };
  store.upsertCharacterArtInStore(next);
  void upsertCharacterArt(next);
}

function identityOf(persona: CompanionPersona): ArtIdentity {
  const { loraPipelineStates, settings } = useBoundStore.getState();
  return resolveArtIdentity(persona, loraPipelineStates[persona.characterId], settings.loraEnabled);
}

/** The scene behind her in chat. No character, so no identity source - generated once. */
export async function generateChatScene(persona: CompanionPersona): Promise<void> {
  log('info', `${persona.displayName}: painting chat scene...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'scene',
    kind: 't2i_base',
    prompt: buildScenePrompt(persona),
    negative: SCENE_NEGATIVE,
    size: SCENE_SIZE,
  });
  commitArt(persona.characterId, { chatBackgroundImagePath: path });
  log('success', `${persona.displayName}: chat scene ready`);
}

/** The transparent character layered over the scene. Re-rolls when SAM2 can't find her in the render. */
export async function generateSprite(persona: CompanionPersona): Promise<void> {
  const identity = identityOf(persona);
  const MAX_ATTEMPTS = 3;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    log('info', `${persona.displayName}: drawing chat sprite (${identity.source}, attempt ${attempt}/${MAX_ATTEMPTS})...`);
    try {
      const path = await renderImage({
        characterId: persona.characterId,
        purpose: 'sprite',
        kind: identity.kind,
        prompt: buildSpritePrompt(identity),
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
  const identity = identityOf(persona);
  log('info', `${persona.displayName}: painting splash art (${identity.source})...`);
  const path = await renderImage({
    characterId: persona.characterId,
    purpose: 'splash',
    kind: identity.kind,
    prompt: buildSplashPrompt(persona, identity),
    negative: SPLASH_NEGATIVE,
    references: identity.referenceImagePaths,
    lora: identity.lora,
    size: SPLASH_SIZE,
  });
  commitArt(persona.characterId, { splashImagePath: path, splashSource: identity.source });
  log('success', `${persona.displayName}: splash art ready (${identity.source})`);
}
