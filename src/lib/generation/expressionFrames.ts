import { genderNote, soloTags } from '../gender';
import { invoke } from '@tauri-apps/api/core';
import { drawing } from '../drawingGate';
import { useBoundStore } from '../../store/useBoundStore';
import { EXPRESSIONS, EXPRESSION_TAGS } from '../../core/types/expression';
import type { Expression } from '../../core/types/expression';
import type { CompanionPersona } from '../../core/types/companion';
import { generatePose } from '../characterArt';
import { STORY_POSES, storyShot, writeStoryPoses } from '../story/poses';
import { pooledPersonas } from './companionPool';
import { HEADMASTER_ART, builtInArt } from '../../data/companionArt';
import { HEADMASTER_VOICE } from '../../data/voices';
import { deleteGeneratedAsset, deleteGeneratedAssets } from '../db';
import { hurry } from './queue';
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
 * Poses: the default one is her chat sprite. In another each face is a picture
 * of its own, keyed `frames:<id>:<pose>:<expression>:<mouth>`; the sprite shows
 * whichever it is told to (CharacterSprite `pose`). `story`: how she acts in
 * stories (story/poses.ts), drawn for the moods they use.
 */
export type Pose = 'default' | (string & {});

export const STORY_POSE: Pose = 'story';

export const frameKey = (characterId: string, expression: Expression, mouth: Mouth, pose: Pose = 'default') =>
  pose === 'default' ? `frames:${characterId}:${expression}:${mouth}` : `frames:${characterId}:${pose}:${expression}:${mouth}`;

/** Her frames the last time they were looked for: the assets they came from, and what was found. */
const framesCache = new Map<string, { assets: Record<string, string>; signature: string; frames: Record<string, string> }>();

/**
 * Her drawn frames (frameKey to path) out of all the generated assets, for a
 * store selector: the same object for as long as her frames stay the same,
 * however often other assets change (a story being made saves itself at every
 * step), so that a sprite re-renders only when one of her own frames does.
 */
export function framesOf(assets: Record<string, string>, characterId: string): Record<string, string> {
  const cached = framesCache.get(characterId);
  if (cached?.assets === assets) return cached.frames;
  const prefix = `frames:${characterId}:`;
  const entries = Object.entries(assets).filter(([key]) => key.startsWith(prefix) && /:(open|half|closed)$/.test(key));
  const signature = entries.map(([key, value]) => `${key}=${value}`).join('\n');
  const frames = cached?.signature === signature ? cached.frames : Object.fromEntries(entries);
  framesCache.set(characterId, { assets, signature, frames });
  return frames;
}
const baseKey = (characterId: string) => `frames:${characterId}:base`;
const faceKey = (characterId: string, expression?: Expression, pose: Pose = 'default') =>
  `frames:${characterId}:${pose === 'default' ? '' : `${pose}:`}face${expression ? `:${expression}` : ''}`;

/**
 * The frame to show: this face, with this mouth or the nearest drawn of it
 * (never another face's mouth, she would jump). In a pose, this face of it,
 * else its calm one; all of it from her chat sprite as long as the pose isn't drawn. Pure.
 */
export function frameFor(frames: Record<string, string>, characterId: string, expression: Expression, mouths: readonly Mouth[], pose: Pose = 'default'): string | undefined {
  const has = (face: Expression, of: Pose) => Boolean(frames[frameKey(characterId, face, 'closed', of)]);
  const shown: Pose = has('neutral', pose) || has(expression, pose) ? pose : 'default';
  const face = has(expression, shown) ? expression : 'neutral';
  return mouths.map((mouth) => frames[frameKey(characterId, face, mouth, shown)]).find(Boolean);
}

/** The image the Studio drew of her with this emotion, in a pose of its own. */
function posedImage(characterId: string, expression: Expression): string | null {
  const set = useBoundStore.getState().studioStates[characterId]?.trainingSetPaths;
  return set?.find((image) => image.expression === expression)?.path ?? null;
}

/** Where the face is in the picture of this emotion: her own, when she has one. */
function faceOf(characterId: string, expression: Expression, pose: Pose = 'default'): unknown {
  if (pose !== 'default') return JSON.parse(asset(faceKey(characterId, expression, pose)) ?? 'null');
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
  /** Said to the model too, for one who isn't like the rest. */
  negative?: string;
  /** How much of the mouth is redrawn, if not the usual. */
  mouthDenoise?: Partial<Record<Mouth, number>>;
}

/** The name the group has in the progress bar. */
export const EXPRESSION_FRAMES = 'Faces and lip-sync';

/**
 * The headmaster, described for his frames. His mouth is inside a moustache and
 * goatee, on a smaller sprite than the rest: "1boy, old man" alone drew lips
 * without his beard, pasted on, so his beard is named and his mouth redrawn less.
 */
export const HEADMASTER_SPRITE: Sprite = {
  characterId: HEADMASTER_VOICE,
  name: 'The headmaster',
  source: HEADMASTER_ART.sprite,
  tags: '1boy, solo, old man, grey hair, swept-back hair, round eyewear, glasses, grey mustache, grey goatee, facial hair, wrinkles',
  expressions: ['neutral'],
  negative: 'lipstick, red lips, young, clean-shaven, woman',
  mouthDenoise: { half: 0.45, open: 0.55 },
};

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
    list.push({ characterId, name: persona.displayName, source, tags: soloTags(tags), expressions: EXPRESSIONS });
  }
  // Those waiting at the bar, after everyone owned: the duel shows their faces and lips.
  for (const persona of pooledPersonas()) {
    const source = characterArt[persona.characterId]?.spriteImagePath;
    if (!source || list.some((s) => s.characterId === persona.characterId)) continue;
    const tags = withoutFaceTags(lookOf(persona, studioStates[persona.characterId]).tags);
    list.push({ characterId: persona.characterId, name: persona.displayName, source, tags: soloTags(tags), expressions: EXPRESSIONS });
  }
  // He names no expressions, but he talks.
  list.push(HEADMASTER_SPRITE);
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

async function draw(sprite: Sprite, expression: Expression, mouth: Mouth, pose: Pose = 'default'): Promise<void> {
  await waitToDraw();
  const face = faceOf(sprite.characterId, expression, pose);
  // A mouth that is not closed is drawn over the same face with the mouth closed.
  const from = mouth !== 'closed' ? asset(frameKey(sprite.characterId, expression, 'closed', pose)) : base(sprite.characterId)?.path;
  if (!face || !from) throw new Error(`${sprite.name} has no ${mouth !== 'closed' ? `${expression} face` : 'sprite'} to draw from yet`);
  const path = await drawing(() => invoke<string>('draw_expression_frame', {
    spritePath: from,
    face,
    region: mouth !== 'closed' ? 'mouth' : 'face',
    // Low keeps her looks; the bigger changes of face need a little more.
    denoise: sprite.mouthDenoise?.[mouth] ?? (mouth === 'open' ? 0.7 : mouth === 'half' ? 0.6 : expression === 'happy' ? 0.45 : 0.5),
    positivePrompt: `${sprite.tags}, ${EXPRESSION_TAGS[expression]}, ${MOUTH_TAGS[mouth]}`,
    negativePrompt: `${BASE_NEGATIVE}, deformed face, extra eyes${sprite.negative ? `, ${sprite.negative}` : ''}`,
    loraName: null,
    loraWeight: null,
  }));
  await recordAsset(frameKey(sprite.characterId, expression, mouth, pose), path);
}

const posesKey = (characterId: string) => `storyposes:${characterId}`;

/** How she stands in stories in each mood: written for her once, from who she is. */
async function storyPosesOf(persona: CompanionPersona): Promise<Record<Expression, string>> {
  const kept = asset(posesKey(persona.characterId));
  if (kept) return { ...STORY_POSES, ...(JSON.parse(kept) as Partial<Record<Expression, string>>) };
  const { studioStates } = useBoundStore.getState();
  const poses = await writeStoryPoses(persona.displayName, lookOf(persona, studioStates[persona.characterId]).prompt, persona.personality + genderNote(persona));
  // Without the language model: the usual ones, and hers for those drawn later.
  if (!poses) return STORY_POSES;
  await recordAsset(posesKey(persona.characterId), JSON.stringify(poses));
  return poses;
}

/** Her in one mood, as she stands in stories: a whole picture of its own, and where her face is in it. */
async function drawStoryPose(sprite: Sprite, expression: Expression): Promise<void> {
  const { characterId } = sprite;
  const persona = resolvePersona(characterId, useBoundStore.getState().proceduralCharacters);
  if (!persona) throw new Error(`${sprite.name} is gone`);
  const pose = storyShot((await storyPosesOf(persona))[expression]);
  await waitToDraw();
  const path = await generatePose(persona, `${pose}, ${EXPRESSION_TAGS[expression]}, ${MOUTH_TAGS.closed}`, { framing: 'cowboy shot', own: base(characterId)?.path });
  const face = await invoke<unknown>('find_face', { spritePath: path }).catch(() => null);
  await recordAsset(faceKey(characterId, expression, STORY_POSE), JSON.stringify(face));
  await recordAsset(frameKey(characterId, expression, 'closed', STORY_POSE), path);
}

/**
 * What is missing for someone to act in a story with these moods: `poses`, to
 * be seen at all in it; `lips`, so that they move as she talks.
 */
export function storyFrames(characterId: string, moods: readonly Expression[]): { poses: GenerationTask[]; lips: GenerationTask[] } {
  const sprite = sprites().find((s) => s.characterId === characterId);
  const none = { poses: [], lips: [] };
  if (!sprite || characterId === HEADMASTER_VOICE || !canDraw()) return none;
  const poses: GenerationTask[] = [];
  const lips: GenerationTask[] = [];
  // A new sprite drops every frame of the old one: first that, or these would go with them.
  const fresh = base(characterId)?.source !== sprite.source;
  if (fresh) poses.push({ key: `${baseKey(characterId)}:${sprite.source}`, label: `${sprite.name}: finding the face`, run: () => prepare(sprite) });
  for (const mood of moods) {
    const key = frameKey(characterId, mood, 'closed', STORY_POSE);
    if (fresh || !asset(key)) poses.push({ key, label: `${sprite.name}: ${mood}, as in stories`, run: () => drawStoryPose(sprite, mood) });
    else if (faceOf(characterId, mood, STORY_POSE))
      for (const mouth of ['open', 'half'] as const) {
        const spoken = frameKey(characterId, mood, mouth, STORY_POSE);
        if (!asset(spoken)) lips.push({ key: spoken, label: `${sprite.name}: ${mood}, talking in stories`, run: () => draw(sprite, mood, mouth, STORY_POSE) });
      }
  }
  return { poses, lips };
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
        tasks.push({ key: `${frameKey(id, expression, 'closed')}:${posed}`, label: frameLabel(sprite.name, expression, 'closed', true), run: () => adoptPosed(sprite, expression, posed) });
        continue;
      }
      if (asset(faceKey(id, expression)) === 'null') continue;
    }
    for (const mouth of MOUTHS) {
      if (expression === 'neutral' && mouth === 'closed') continue;
      if (posed && expression !== 'neutral' && mouth === 'closed') continue;
      if (!fresh && asset(frameKey(id, expression, mouth))) continue;
      tasks.push({ key: frameKey(id, expression, mouth), label: frameLabel(sprite.name, expression, mouth), run: () => draw(sprite, expression, mouth) });
    }
  }
  return tasks;
}

/** The progress bar's line for a frame being drawn. */
export const frameLabel = (name: string, expression: Expression, mouth: Mouth, posed = false) =>
  `${name}: ${expression}${posed ? ', her own pose' : mouth === 'open' ? ', talking' : mouth === 'half' ? ', speaking' : ''}`;

export const expressionFrames: Producer = {
  group: EXPRESSION_FRAMES,
  available: canDraw,
  missing: () => sprites().flatMap(tasksFor),
};

export interface DrawnFrame {
  key: string;
  expression: Expression;
  mouth: Mouth;
  path: string;
}

/**
 * Her frames that were drawn (not her sprite itself, nor a Studio picture
 * taken as a face), from her generated assets. Pure.
 */
export function drawnFrames(characterId: string, assets: Record<string, string>, posed: (expression: Expression) => string | null = () => null): DrawnFrame[] {
  const frames: DrawnFrame[] = [];
  for (const expression of EXPRESSIONS) {
    for (const mouth of MOUTHS) {
      const key = frameKey(characterId, expression, mouth);
      const path = assets[key];
      if (!path || (mouth === 'closed' && (expression === 'neutral' || path === posed(expression)))) continue;
      frames.push({ key, expression, mouth, path });
    }
  }
  return frames;
}

/** Her frames that were drawn, now. */
export function drawnFramesOf(characterId: string): DrawnFrame[] {
  const posed = (expression: Expression) => (characterId === HEADMASTER_VOICE ? null : posedImage(characterId, expression));
  return drawnFrames(characterId, useBoundStore.getState().generatedAssets, posed);
}

/** The keys a redraw forgets: a face takes the mouths drawn over it along. Pure. */
export function keysToRedraw(characterId: string, expression: Expression, mouth: Mouth): string[] {
  return mouth === 'closed' ? MOUTHS.map((m) => frameKey(characterId, expression, m)) : [frameKey(characterId, expression, mouth)];
}

async function forget(characterId: string, keys: string[]): Promise<void> {
  const drawn = new Map(drawnFramesOf(characterId).map((f) => [f.key, f.path]));
  const { dropGeneratedAssets } = useBoundStore.getState();
  for (const key of keys) {
    dropGeneratedAssets(key);
    await deleteGeneratedAsset(key);
  }
  // Only files the frames drew: never her sprite, nor a Studio picture.
  const files = keys.map((key) => drawn.get(key)).filter((path): path is string => Boolean(path));
  if (files.length) await invoke('delete_media', { paths: files }).catch(() => {});
  hurry(EXPRESSION_FRAMES, `frames:${characterId}:`);
}

/**
 * Draws one frame again (a mouth that came out wrong, say), and the mouths
 * drawn over it if it is a face: the background generation sees them missing.
 */
export function redrawFrame(characterId: string, expression: Expression, mouth: Mouth): Promise<void> {
  return forget(characterId, keysToRedraw(characterId, expression, mouth));
}

/** Draws all her frames again, from finding her face in her sprite on. */
export async function redrawAllFrames(characterId: string): Promise<void> {
  const keys = Object.keys(useBoundStore.getState().generatedAssets).filter((key) => key.startsWith(`frames:${characterId}:`));
  await forget(characterId, keys);
}

/** Where her face is in the picture of this emotion, if it was found. */
export function faceBoxOf(characterId: string, expression: Expression): { x: number; y: number; width: number; height: number } | null {
  const face = faceOf(characterId, expression);
  return face && typeof face === 'object' ? (face as { x: number; y: number; width: number; height: number }) : null;
}
