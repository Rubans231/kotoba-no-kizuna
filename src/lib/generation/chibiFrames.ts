import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import { CHIBI_POSES, CHIBI_TAGS, chibiKey, chibiRefKey, featuredFive } from '../chibi';
import type { ChibiPose } from '../chibi';
import { monthOf } from '../shop';
import { resolvePersona } from '../personaResolver';
import { BASE_NEGATIVE } from '../renderImage';
import { lookOf } from '../studioState';
import { today } from '../today';
import { asset, canDraw, recordAsset, waitToDraw } from './assets';
import { withoutFaceTags } from './expressionFrames';
import type { GenerationTask, Producer } from './queue';

/** The name of the group in the progress bar. */
export const CHIBI_FRAMES = 'Chibi pawn';

const SIZE = 512;
const STYLE = 'chibi, super deformed, 2 heads tall, big head, tiny body, full body, simple white background, flat colors, anime style';
const NEGATIVE = `${BASE_NEGATIVE}, realistic proportions, tall, cropped, text, watermark, multiple girls`;

/** Her sprite as a file to draw from: shipped art is stored once. */
async function reference(characterId: string): Promise<string | null> {
  const known = asset(chibiRefKey(characterId));
  if (known) return known;
  const { characterArt } = useBoundStore.getState();
  const source = builtInArt(characterId)?.sprite ?? characterArt[characterId]?.spriteImagePath;
  if (!source) return null;
  const path = source.startsWith('/characters/')
    ? await invoke<string>('store_sprite', { bytes: Array.from(new Uint8Array(await (await fetch(source)).arrayBuffer())) })
    : source;
  await recordAsset(chibiRefKey(characterId), path);
  return path;
}

async function draw(characterId: string, pose: ChibiPose): Promise<void> {
  await waitToDraw();
  const { proceduralCharacters, studioStates } = useBoundStore.getState();
  const persona = resolvePersona(characterId, proceduralCharacters);
  const ref = await reference(characterId);
  if (!persona || !ref) throw new Error('She has no sprite to draw a chibi from yet');
  const tags = withoutFaceTags(lookOf(persona, studioStates[characterId]).tags);
  const path = await invoke<string>('generate_character_image', {
    kind: 'single_ipa',
    positivePrompt: `1girl, solo, ${tags}, ${CHIBI_TAGS[pose]}, ${STYLE}`,
    negativePrompt: NEGATIVE,
    referenceImagePaths: [ref],
    inputImagePath: null,
    maskPng: null,
    loraName: null,
    loraWeight: null,
    width: SIZE,
    height: SIZE,
    cutout: true,
    // Her look carries over, the proportions and the pose do not.
    referenceStrength: 0.45,
    background: true,
  });
  await recordAsset(chibiKey(characterId, pose), path);
}

/** The featured five-star of this month first, then next month's. */
export function featuredIds(day: string): string[] {
  const [year, month] = monthOf(day).split('-').map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  return [...new Set([featuredFive(monthOf(day)).characterId, featuredFive(next).characterId])];
}

export const chibiFrames: Producer = {
  group: CHIBI_FRAMES,
  available: canDraw,
  missing: () =>
    featuredIds(today()).flatMap((id): GenerationTask[] =>
      CHIBI_POSES.filter((pose) => !asset(chibiKey(id, pose))).map((pose) => ({
        key: chibiKey(id, pose),
        label: `${resolvePersona(id, useBoundStore.getState().proceduralCharacters)?.displayName ?? id}: chibi, ${pose}`,
        run: () => draw(id, pose),
      })),
    ),
};
