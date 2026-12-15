import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { EXPRESSIONS, EXPRESSION_TAGS } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';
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

export type Mouth = 'closed' | 'open';

export const frameKey = (characterId: string, expression: Expression, mouth: Mouth) => `frames:${characterId}:${expression}:${mouth}`;
const baseKey = (characterId: string) => `frames:${characterId}:base`;
const faceKey = (characterId: string) => `frames:${characterId}:face`;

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

async function draw(sprite: Sprite, expression: Expression, mouth: Mouth): Promise<void> {
  await waitToDraw();
  const face = JSON.parse(asset(faceKey(sprite.characterId)) ?? 'null');
  // The open mouth is drawn over the same face with the mouth closed.
  const from = mouth === 'open' ? asset(frameKey(sprite.characterId, expression, 'closed')) : base(sprite.characterId)?.path;
  if (!face || !from) throw new Error(`${sprite.name} has no ${mouth === 'open' ? `${expression} face` : 'sprite'} to draw from yet`);
  const path = await invoke<string>('draw_expression_frame', {
    spritePath: from,
    face,
    region: mouth === 'open' ? 'mouth' : 'face',
    // Low keeps her looks; the bigger changes of face need a little more.
    denoise: mouth === 'open' ? 0.7 : expression === 'happy' ? 0.45 : 0.5,
    positivePrompt: `${sprite.tags}, ${EXPRESSION_TAGS[expression]}, ${mouth === 'open' ? 'open mouth, talking' : 'closed mouth'}`,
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
    for (const mouth of ['closed', 'open'] as const) {
      if (expression === 'neutral' && mouth === 'closed') continue;
      if (!fresh && asset(frameKey(id, expression, mouth))) continue;
      tasks.push({ key: frameKey(id, expression, mouth), label: `${sprite.name}: ${expression}${mouth === 'open' ? ', talking' : ''}`, run: () => draw(sprite, expression, mouth) });
    }
  }
  return tasks;
}

export const expressionFrames: Producer = {
  group: 'Faces and lip-sync',
  available: canDraw,
  missing: () => sprites().flatMap(tasksFor),
};
