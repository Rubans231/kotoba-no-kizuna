import { describe, expect, it } from 'vitest';
import { fixFor } from './recover';

describe('fixes for known problems', () => {
  it('offers to download SAM2 when it is missing', () => {
    const error = 'SAM2 model not installed (vision_encoder_fp16.onnx not found in /home/robin/.local/share/com.rubans231.kotobanokizuna/models/sam2) - run ./scripts/download-sam2.sh';
    expect(fixFor(error)?.id).toBe('sam2');
    expect(fixFor('SAM2 model not installed (x not found in y) - download it from the app, or run ./scripts/download-sam2.sh')?.id).toBe('sam2');
  });

  it('offers nothing for problems it cannot fix', () => {
    expect(fixFor('ComfyUI execution failed: out of memory')).toBeNull();
    expect(fixFor('')).toBeNull();
    expect(fixFor(null)).toBeNull();
  });
});
