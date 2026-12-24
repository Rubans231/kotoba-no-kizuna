import { EXPRESSIONS } from '../core/types/expression';
import type { Expression } from '../core/types/expression';
import { frameKey } from './generation/expressionFrames';
import { clipKey } from './video';

/**
 * What the profile shows of the hero on its right, one per character:
 *   splash            her splash art, still
 *   animated          the moving sprite (poses, lips)
 *   animated:<face>   the same with that expression
 *   sprite            the sprite, still
 *   face:<face>       a still sprite with that expression
 *   scene             her chat scene
 *   clip              her cutscene, a video (src/lib/video.ts)
 */
export interface HeroOption {
  value: string;
  label: string;
}

export interface HeroArt {
  splash: string | null;
  sprite: string | null;
  scene: string | null;
}

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The choices she has, from the art she has. */
export function heroOptions(art: HeroArt, assets: Record<string, string>, characterId: string): HeroOption[] {
  const faces = EXPRESSIONS.filter((e) => e !== 'neutral' && assets[frameKey(characterId, e, 'closed')]);
  const options: HeroOption[] = [];
  if (art.splash) options.push({ value: 'splash', label: 'Splash art (still)' });
  if (art.sprite) {
    options.push({ value: 'animated', label: 'Animated (moves and breathes)' });
    for (const face of faces) options.push({ value: `animated:${face}`, label: `Animated, ${face}` });
    options.push({ value: 'sprite', label: 'Sprite (still)' });
    for (const face of faces) options.push({ value: `face:${face}`, label: `${title(face)} face (still)` });
  }
  if (art.scene) options.push({ value: 'scene', label: 'Chat scene' });
  if (assets[clipKey(characterId)]) options.push({ value: 'clip', label: 'Cutscene (video)' });
  return options;
}

/** The choice if it is one she has, else the best she has. */
export function pickHero(wanted: string, options: HeroOption[]): string | null {
  return options.find((o) => o.value === wanted)?.value ?? options[0]?.value ?? null;
}

export interface HeroView {
  kind: 'image' | 'animated' | 'video';
  /** A still, or the sprite to move. */
  src: string;
  expression: Expression;
  /** A sprite with a transparent background (stands on a platform), or a picture that fills the space. */
  cutout: boolean;
  /** `src` is a file of the app data folder, not a URL. */
  file?: boolean;
}

/** What to draw for a choice, given paths of her art. */
export function heroView(choice: string, art: HeroArt, assets: Record<string, string>, characterId: string): HeroView | null {
  const [kind, face] = choice.split(':') as [string, Expression | undefined];
  const expression = face && (EXPRESSIONS as readonly string[]).includes(face) ? face : 'neutral';
  if (kind === 'splash' && art.splash) return { kind: 'image', src: art.splash, expression: 'neutral', cutout: false };
  if (kind === 'clip' && assets[clipKey(characterId)]) return { kind: 'video', src: assets[clipKey(characterId)], expression: 'neutral', cutout: false, file: true };
  if (kind === 'scene' && art.scene) return { kind: 'image', src: art.scene, expression: 'neutral', cutout: false };
  if (kind === 'animated' && art.sprite) return { kind: 'animated', src: art.sprite, expression, cutout: true };
  if (kind === 'sprite' && art.sprite) return { kind: 'image', src: art.sprite, expression: 'neutral', cutout: true };
  if (kind === 'face' && art.sprite) {
    const path = assets[frameKey(characterId, expression, 'closed')];
    return { kind: 'image', src: path ?? art.sprite, expression, cutout: true, file: !!path };
  }
  return null;
}
