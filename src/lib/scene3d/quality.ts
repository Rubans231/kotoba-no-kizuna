/**
 * How much the 3D scenes of the summons and the farewell may ask of the
 * graphics card. The app usually has a language model (and sometimes
 * ComfyUI) loaded on the same GPU, so the scenes are built to stay small:
 * a few MB of textures, no shadow maps above 1024, bloom at half size, and
 * everything released when a scene closes.
 *
 * Setting `ui.effects3d`: `auto` picks from the GPU, `high` and `low` force
 * a tier, `off` keeps the flat 2D versions.
 */
export type Effects3d = 'auto' | 'high' | 'low' | 'off';

export interface QualityProfile {
  tier: 'high' | 'low';
  /** Highest device-pixel ratio the canvas renders at. */
  maxDpr: number;
  /** At most this many pixels are drawn; bigger windows are drawn smaller and scaled up. */
  maxPixels: number;
  /** Multisampling of the post-processing buffers (0: none). */
  msaa: number;
  /** Bloom post-processing (half resolution). */
  bloom: boolean;
  /** Shadow maps; their size when on. */
  shadows: number | false;
  /** Multiplier for particle counts, 0..1. */
  particles: number;
  antialias: boolean;
}

/**
 * Video memory, roughly, at the high tier's cap (a 1440p window): the
 * half-float buffers of the bloom (2x multisampled) are ~120 MB, textures
 * under 20 MB. The low tier draws straight to the screen: under 30 MB.
 */
export const PROFILES: Record<'high' | 'low', QualityProfile> = {
  high: { tier: 'high', maxDpr: 1.5, maxPixels: 3_700_000, msaa: 2, bloom: true, shadows: 1024, particles: 1, antialias: true },
  low: { tier: 'low', maxDpr: 1, maxPixels: 1_300_000, msaa: 0, bloom: false, shadows: false, particles: 0.45, antialias: false },
};

/** The device-pixel ratio to draw a `width`x`height` (CSS px) canvas at. */
export function pixelRatio(profile: QualityProfile, width: number, height: number, devicePixelRatio: number): number {
  const byBudget = Math.sqrt(profile.maxPixels / Math.max(1, width * height));
  return Math.max(0.5, Math.min(profile.maxDpr, devicePixelRatio, byBudget));
}

/** Renderers that draw on the CPU: 3D there would be a slideshow. */
const SOFTWARE = /llvmpipe|swiftshader|softpipe|software|basic render|microsoft basic/i;
/** Integrated graphics that share memory with the system: fine, but without the extras. */
const INTEGRATED = /intel|uhd|iris|hd graphics|mali|adreno|powervr|apple gpu|radeon\(tm\) graphics|vega \d+ graphics/i;

/**
 * The GPU's name as far as it is true. WebKit hides it and says "Apple GPU"
 * on every system, so WebKitGTK (the app on Linux) says so of any card, and a
 * GeForce was drawn at Low as if integrated. Off a Mac that means unknown:
 * High, and FrameBudget steps down if the machine can't keep up. Pure.
 */
export function knownGpu(renderer: string | null, platform: string): string | null {
  return renderer === 'Apple GPU' && !/^(mac|iphone|ipad)/i.test(platform) ? null : renderer;
}

/**
 * The tier to use, or null for the 2D fallback.
 * `gpu` is the unmasked renderer string, when the browser tells it.
 */
export function pickQuality(setting: Effects3d, reduceMotion: boolean, webgl: boolean, gpu: string | null): QualityProfile | null {
  if (reduceMotion || setting === 'off' || !webgl) return null;
  if (setting === 'high') return PROFILES.high;
  if (setting === 'low') return PROFILES.low;
  if (gpu && (SOFTWARE.test(gpu) || INTEGRATED.test(gpu))) return PROFILES.low;
  return PROFILES.high;
}

/**
 * Frame times, to step down when the machine can't keep up (another program
 * is using the GPU, say). Drops a tier once when the median of the last
 * `window` frames is over `budgetMs`; never steps back up within a scene.
 */
export class FrameBudget {
  private times: number[] = [];
  private dropped = false;
  private readonly budgetMs: number;
  private readonly window: number;
  constructor(budgetMs = 26, window = 45) {
    this.budgetMs = budgetMs;
    this.window = window;
  }

  /** Adds a frame; true when the scene should drop to the low tier now. */
  add(ms: number): boolean {
    if (this.dropped) return false;
    this.times.push(ms);
    if (this.times.length < this.window) return false;
    if (this.times.length > this.window) this.times.shift();
    const sorted = [...this.times].sort((a, b) => a - b);
    if (sorted[Math.floor(sorted.length / 2)] > this.budgetMs) {
      this.dropped = true;
      return true;
    }
    return false;
  }
}
