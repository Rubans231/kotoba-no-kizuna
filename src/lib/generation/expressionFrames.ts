import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { EXPRESSIONS, EXPRESSION_TAGS } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';
import { pooledPersonas } from './companionPool';
import { HEADMASTER_ART, builtInArt } from '../../data/companionArt';
import { HEADMASTER_VOICE } from '../../data/voices';
import { deleteGeneratedAssets } from '../db';
import { resolvePersona } from '../personaResolver';
import { BASE_NEGATIVE } from '../renderImage';
import { lookOf } from '../studioState';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import type { GenerationTask, Producer } from './queue';

/**
 * Each character's sprite with other faces, and with her mouth open, for
 * expressions and lip-sync (src-tauri/src/ai/expressions.rs). Kept as
 * generated_assets:
 *
 *   frames:<id>:base               the sprite they are drawn from, as {source, path}
 *   frames:<id>:face               where the face is, or null if none was found
 *   frames:<id>:<expression>:<mouth>  each frame; neutral:closed is the sprite itself
 */

/** Closed, parted for the in-between of speech, and wide open. */
export type Mouth = 'closed' | 'half' | 'open';
export const MOUTHS: readonly Mouth[] = ['closed', 'half', 'open'];

/**
 * Poses: only the default one is drawn. A drawn pose (arms up, a hand on her
 * cheek) would be keyed `frames:<id>:<pose>:<expression>:<mouth>` and drawn
 * from its own base; the sprite shows whichever it is told to (CharacterSprite `pose`).
 */
export type Pose = 'default' | (string & {});

export const frameKey = (characterId: string, expression: Expression, mouth: Mouth, pose: Pose = 'default') =>
  pose === 'default' ? `frames:${characterId}:${expression}:${mouth}` : `frames:${characterId}:${pose}:${expression}:${mouth}`;
const baseKey = (characterId: string) => `frames:${characterId}:base`;
const faceKey = (characterId: string, expression?: Expression) =>
  expression ? `frames:${characterId}:face:${expression}` : `frames:${characterId}:face`;

/** The image the Studio drew of her with this emotion, in a pose of its own. */
function posedImage(characterId: string, expression: Expression): string | null {
  const set = useBoundStore.getState().studioStates[characterId]?.trainingSetPaths;
  return set?.find((image) => image.expression === expression)?.path ?? null;
}

/** Where the face is in the picture of this emotion: her own, when she has one. */
function faceOf(characterId: string, expression: Expression): unknown {
  const own = asset(faceKey(characterId, expression));
  return JSON.parse(own ?? asset(faceKey(characterId)) ?? 'null');
}

interface Sprite {
  characterId: string;
  name: string;
  /** A URL of the app (shipped art) or a file path (generated art). */
  source: string;
  /** Who it is, as tags for the image model, without what a face does. */
  tags: string;
  expressions: readonly Expression[];
}

/** Tags about the face would fight the expression drawn. */
const FACE_TAGS = /\b(smile|smiling|grin|grinning|frown|blush|wink|one eye closed|open mouth|closed mouth|teeth|tongue|pout|tears|crying|laugh\w*|expression)\b/i;

export function withoutFaceTags(tags: string): string {
  return tags
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag && !FACE_TAGS.test(tag))
    .join(', ');
}

/** Everyone who appears in a chat, the companion of the open chat first. */
function sprites(): Sprite[] {
  const { companions, activeCompanionId, proceduralCharacters, studioStates, characterArt } = useBoundStore.getState();
  const owned = Object.values(companions).sort((a, b) => Number(b.instanceId === activeCompanionId) - Number(a.instanceId === activeCompanionId));
  const list: Sprite[] = [];
  for (const { characterId } of owned) {
    const persona = resolvePersona(characterId, proceduralCharacters);
    const source = builtInArt(characterId)?.sprite ?? characterArt[characterId]?.spriteImagePath;
    if (!persona || !source) continue;
    const tags = withoutFaceTags(lookOf(persona, studioStates[characterId]).tags);
    list.push({ characterId, name: persona.displayName, source, tags: `1girl, solo, ${tags}`, expressions: EXPRESSIONS });
  }
  // Those waiting at the bar, after everyone owned: the duel shows their faces and lips.
  for (const persona of pooledPersonas()) {
    const source = characterArt[persona.characterId]?.spriteImagePath;
    if (!source || list.some((s) => s.characterId === persona.characterId)) continue;
    const tags = withoutFaceTags(lookOf(persona, studioStates[persona.characterId]).tags);
    list.push({ characterId: persona.characterId, name: persona.displayName, source, tags: `1girl, solo, ${tags}`, expressions: EXPRESSIONS });
  }
  // He names no expressions, but he talks.
  list.push({ characterId: HEADMASTER_VOICE, name: 'The headmaster', source: HEADMASTER_ART.sprite, tags: '1boy, solo, old man', expressions: ['neutral'] });
  return list;
}

function base(characterId: string): { source: string; path: string } | null {
  const value = asset(baseKey(characterId));
  return value ? JSON.parse(value) : null;
}

/** Shipped art is a URL of the app; generated art is a file. */
const isShippedArt = (source: string) => source.startsWith('/characters/');

async function storeShipped(url: string): Promise<string> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  return invoke<string>('store_sprite', { bytes: Array.from(bytes) });
}

/** Keeps the sprite as a PNG to draw from, and finds the face in it. Drops frames of an older sprite. */
async function prepare(sprite: Sprite): Promise<void> {
  await waitToDraw();
  await deleteGeneratedAssets(`frames:${sprite.characterId}:`);
  useBoundStore.getState().dropGeneratedAssets(`frames:${sprite.characterId}:`);
  const path = isShippedArt(sprite.source) ? await storeShipped(sprite.source) : sprite.source;
  const face = await invoke<unknown>('find_face', { spritePath: path });
  await recordAsset(faceKey(sprite.characterId), JSON.stringify(face));
  await recordAsset(frameKey(sprite.characterId, 'neutral', 'closed'), path);
  await recordAsset(baseKey(sprite.characterId), JSON.stringify({ source: sprite.source, path }));
}

const MOUTH_TAGS: Record<Mouth, string> = { closed: 'closed mouth', half: 'slightly open mouth, parted lips', open: 'open mouth, talking' };

/** Her posed picture of this emotion becomes the frame itself: only her mouth is drawn over it. */
async function adoptPosed(sprite: Sprite, expression: Expression, path: string): Promise<void> {
  await waitToDraw();
  const face = await invoke<unknown>('find_face', { spritePath: path });
  await recordAsset(faceKey(sprite.characterId, expression), JSON.stringify(face));
  // Mouths drawn over an older picture no longer fit.
  await deleteGeneratedAssets(`frames:${sprite.characterId}:${expression}:`);
  useBoundStore.getState().dropGeneratedAssets(`frames:${sprite.characterId}:${expression}:`);
  await recordAsset(frameKey(sprite.characterId, expression, 'closed'), path);
}

async function draw(sprite: Sprite, expression: Expression, mouth: Mouth): Promise<void> {
  await waitToDraw();
  const face = faceOf(sprite.characterId, expression);
  // A mouth that is not closed is drawn over the same face with the mouth closed.
  const from = mouth !== 'closed' ? asset(frameKey(sprite.characterId, expression, 'closed')) : base(sprite.characterId)?.path;
  if (!face || !from) throw new Error(`${sprite.name} has no ${mouth !== 'closed' ? `${expression} face` : 'sprite'} to draw from yet`);
  const path = await invoke<string>('draw_expression_frame', {
    spritePath: from,
    face,
    region: mouth !== 'closed' ? 'mouth' : 'face',
    // Low keeps her looks; the bigger changes of face need a little more.
    denoise: mouth === 'open' ? 0.7 : mouth === 'half' ? 0.6 : expression === 'happy' ? 0.45 : 0.5,
    positivePrompt: `${sprite.tags}, ${EXPRESSION_TAGS[expression]}, ${MOUTH_TAGS[mouth]}`,
    negativePrompt: `${BASE_NEGATIVE}, deformed face, extra eyes`,
    loraName: null,
    loraWeight: null,
  });
  await recordAsset(frameKey(sprite.characterId, expression, mouth), path);
}

function tasksFor(sprite: Sprite): GenerationTask[] {
  const id = sprite.characterId;
  const fresh = base(id)?.source !== sprite.source;
  const tasks: GenerationTask[] = [];
  if (fresh) tasks.push({ key: `${baseKey(id)}:${sprite.source}`, label: `${sprite.name}: finding the face`, run: () => prepare(sprite) });
  // No face was found: she keeps her one picture.
  else if (asset(faceKey(id)) === 'null') return [];
  for (const expression of sprite.expressions) {
    const posed = sprite.characterId === HEADMASTER_VOICE ? null : posedImage(id, expression);
    if (posed && expression !== 'neutral') {
      if (asset(frameKey(id, expression, 'closed')) !== posed) {
        tasks.push({ key: `${frameKey(id, expression, 'closed')}:${posed}`, label: `${sprite.name}: ${expression}, her own pose`, run: () => adoptPosed(sprite, expression, posed) });
        continue;
      }
      if (asset(faceKey(id, expression)) === 'null') continue;
    }
    for (const mouth of MOUTHS) {
      if (expression === 'neutral' && mouth === 'closed') continue;
      if (posed && expression !== 'neutral' && mouth === 'closed') continue;
      if (!fresh && asset(frameKey(id, expression, mouth))) continue;
      tasks.push({ key: frameKey(id, expression, mouth), label: `${sprite.name}: ${expression}${mouth === 'open' ? ', talking' : mouth === 'half' ? ', speaking' : ''}`, run: () => draw(sprite, expression, mouth) });
    }
  }
  return tasks;
}

export const expressionFrames: Producer = {
  group: 'Faces and lip-sync',
  available: canDraw,
  missing: () => sprites().flatMap(tasksFor),
};
