import { invoke } from '@tauri-apps/api/core';
import { drawing } from './drawingGate';
import { useBoundStore } from '../store/useBoundStore';
import type { CharacterImageKind } from '../core/types/characterImage';
import { insertCharacterImage } from './db';
import { waitForTrainingIdle } from './gpuGate';

export const BASE_NEGATIVE = 'lowres, blurry, bad anatomy, extra limbs, watermark, signature, text, jpeg artifacts';

export interface RenderRequest {
  /** Who and what the image is for. */
  characterId: string;
  purpose: CharacterImageKind;
  /** A workflow in src-tauri/comfyui/configs/. */
  kind: 't2i_base' | 'single_ipa' | 'four_ipa' | 'inpaint';
  prompt: string;
  negative?: string;
  /** What the character looks like. four_ipa takes two to four, single_ipa one. */
  references?: string[];
  /** For inpaint: the image, and a PNG of its size that is white where it should be redrawn. */
  editedImage?: { path: string; mask: Uint8Array };
  lora?: { name: string; weight: number } | null;
  size?: { width: number; height: number };
  cutout?: boolean;
  /** 0 to 1.5, how strongly the references decide the pose and props too. Lower: the prompt can change them. */
  referenceStrength?: number;
  /** Nobody is waiting for it: it leaves the graphics card to a conversation that is going on. */
  background?: boolean;
}

/**
 * Renders one image in ComfyUI, records it in the archive and returns its
 * path. Waits while LoRA training has the GPU.
 */
export async function renderImage(request: RenderRequest): Promise<string> {
  await waitForTrainingIdle();
  const path = await drawing(() => invoke<string>('generate_character_image', {
    kind: request.kind,
    positivePrompt: request.prompt,
    negativePrompt: request.negative ?? BASE_NEGATIVE,
    referenceImagePaths: request.references ?? [],
    inputImagePath: request.editedImage?.path ?? null,
    maskPng: request.editedImage ? Array.from(request.editedImage.mask) : null,
    loraName: request.lora?.name ?? null,
    loraWeight: request.lora?.weight ?? null,
    width: request.size?.width ?? null,
    height: request.size?.height ?? null,
    cutout: request.cutout ?? false,
    referenceStrength: request.referenceStrength ?? null,
    background: request.background ?? false,
  }));
  // Nothing back is a failure, not a picture: what waits for it would otherwise ask again forever.
  if (!path) throw new Error('ComfyUI gave no image');
  const image = {
    path,
    characterId: request.characterId,
    kind: request.purpose,
    prompt: request.prompt,
    createdAt: new Date().toISOString(),
  };
  useBoundStore.getState().addCharacterImage(image);
  await insertCharacterImage(image);
  return path;
}

/** One reference goes through the single-image workflow; more are joined. */
export function referenceWorkflow(references: string[]): 'single_ipa' | 'four_ipa' {
  return references.length > 1 ? 'four_ipa' : 'single_ipa';
}

/** The name ComfyUI knows a LoRA file by. */
export function loraNameFromPath(loraPath: string): string {
  const file = loraPath.split(/[\\/]/).pop() ?? loraPath;
  return file.replace(/\.safetensors$/i, '');
}
