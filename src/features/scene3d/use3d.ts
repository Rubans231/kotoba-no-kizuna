import { useBoundStore } from '../../store/useBoundStore';
import { knownGpu, pickQuality } from '../../lib/scene3d/quality';
import type { QualityProfile } from '../../lib/scene3d/quality';

let probed: { webgl: boolean; gpu: string | null } | null = null;

/** Asks the browser once for WebGL2 and the GPU's name. No three.js here: it loads with the first scene. */
function probe(): { webgl: boolean; gpu: string | null } {
  if (probed) return probed;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return (probed = { webgl: false, gpu: null });
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probed = { webgl: true, gpu: knownGpu(gpu, navigator.platform) };
  } catch {
    probed = { webgl: false, gpu: null };
  }
  return probed;
}

/** Scenes that failed this run (a lost context, a shader that won't compile): 2D for the rest of it. */
let broken = false;
export const markBroken = () => void (broken = true);

/** The 3D tier to draw at, or null for the 2D version (Settings > Appearance > Summon effects). */
export function use3d(): QualityProfile | null {
  const setting = useBoundStore((s) => s.settings.ui.effects3d);
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  // The system's "reduce motion" counts too, as it does for the 2D animations' CSS.
  const systemReduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (broken || setting === 'off' || reduceMotion || systemReduce) return null;
  const { webgl, gpu } = probe();
  return pickQuality(setting, reduceMotion, webgl, gpu);
}
