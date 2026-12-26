import { describe, expect, it } from 'vitest';
import { fixFor } from './recover';

describe('fixes for known problems', () => {
  it('offers to download SAM2 when it is missing', () => {
    const error = 'SAM2 model not installed (vision_encoder_fp16.onnx not found in /home/robin/.local/share/com.rubans231.kotobanokizuna/models/sam2) - run ./scripts/download-sam2.sh';
    expect(fixFor(error)?.id).toBe('sam2');
    expect(fixFor('SAM2 model not installed (x not found in y) - download it from the app, or run ./scripts/download-sam2.sh')?.id).toBe('sam2');
  });

  it("offers to repair ComfyUI when its venv lacks packages its code needs", () => {
    const error =
      "Couldn't start /home/robin/comfy/.venv/bin/python: it stopped while starting. ComfyUI was updated but its Python packages weren't: comfy_aimdo is missing. Repair ComfyUI installs into /home/robin/comfy/.venv what it lacks, for ComfyUI: comfy-aimdo>=0.2.0. Log: /home/robin/.local/share/com.rubans231.kotobanokizuna/logs/comfyui.log";
    expect(fixFor(error)?.id).toBe('comfyui-packages');
    expect(fixFor(`sprite: ${error}`)?.action).toBe('Repair ComfyUI');
    // Not a venv, or nothing the repair would install: said, but no button.
    expect(fixFor("ComfyUI needs the Python module cv2, which /home/robin/comfy/.venv doesn't have, though it has everything ComfyUI's requirements.txt lists.")).toBeNull();
    expect(fixFor("Couldn't start ComfyUI: its Python packages are out of date, and installing them failed: uv failed")).toBeNull();
  });

  it('offers nothing for problems it cannot fix', () => {
    expect(fixFor('ComfyUI execution failed: out of memory')).toBeNull();
    expect(fixFor('')).toBeNull();
    expect(fixFor(null)).toBeNull();
  });
});
