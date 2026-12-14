import { invoke } from '@tauri-apps/api/core';

export const BASE_NEGATIVE = 'lowres, blurry, bad anatomy, extra limbs, watermark, signature, text, jpeg artifacts';

export interface RenderRequest {
  /** A workflow in src-tauri/comfyui/configs/. */
  kind: 't2i_base' | 'single_ipa' | 'four_ipa' | 'inpaint';
  prompt: string;
  negative?: string;
  /** What the character looks like. four_ipa takes two to four, single_ipa one. */
  references?: string[];
  lora?: { name: string; weight: number } | null;
  size?: { width: number; height: number };
  cutout?: boolean;
}

/** Renders one image in ComfyUI and returns its path. */
export async function renderImage(request: RenderRequest): Promise<string> {
  return invoke<string>('generate_character_image', {
    kind: request.kind,
    positivePrompt: request.prompt,
    negativePrompt: request.negative ?? BASE_NEGATIVE,
    referenceImagePaths: request.references ?? [],
    inputImagePath: null,
    maskPng: null,
    loraName: request.lora?.name ?? null,
    loraWeight: request.lora?.weight ?? null,
    width: request.size?.width ?? null,
    height: request.size?.height ?? null,
    cutout: request.cutout ?? false,
  });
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
