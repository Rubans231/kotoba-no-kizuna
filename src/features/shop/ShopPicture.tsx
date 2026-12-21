import type { LucideIcon } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { artSrc } from '../../lib/artUrl';
import { SHOP_PICTURES, shopPictureKey } from '../../lib/generation/shopPictures';

type State = 'ready' | 'drawing' | 'queued' | 'paused' | 'failed' | 'off';

const TEXT: Record<Exclude<State, 'ready'>, string> = {
  drawing: 'Drawing it now...',
  queued: 'Waiting to be drawn',
  paused: 'Drawing is paused',
  failed: 'Could not be drawn yet',
  off: 'Pictures need ComfyUI',
};

/** Where a picture is: made, being made, waiting, or why it is not coming. */
function usePictureState(itemId: string, name: string): State {
  const made = useBoundStore((s) => Boolean(s.generatedAssets[shopPictureKey(itemId)]));
  const drawing = useBoundStore((s) => s.generation.running && s.generation.group === SHOP_PICTURES && s.generation.current === name);
  const failed = useBoundStore((s) => s.generation.error?.startsWith(`${name}:`) ?? false);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const comfy = useBoundStore((s) => s.engines.comfy);
  if (made) return 'ready';
  if (drawing) return 'drawing';
  if (failed) return 'failed';
  if (!comfy || (comfy.problem && comfy.state !== 'external')) return 'off';
  return paused ? 'paused' : 'queued';
}

/**
 * The picture of a shop item. The space is always there, so the page does not
 * jump when pictures arrive: until then it shows the kind of item and where its
 * picture is in the background generation (src/lib/generation/shopPictures.ts).
 */
export function ShopPicture({ itemId, name, icon: Icon }: { itemId: string; name: string; icon: LucideIcon }) {
  const state = usePictureState(itemId, name);
  const path = useBoundStore((s) => s.generatedAssets[shopPictureKey(itemId)]);
  if (state === 'ready') return <img className="shop-offer__picture" src={artSrc(path) ?? ''} alt="" draggable={false} />;
  return (
    <div className={`shop-offer__picture shop-offer__picture--empty ${state === 'drawing' || state === 'queued' ? 'shop-offer__picture--busy' : ''}`} role="img" aria-label={`${name}: ${TEXT[state]}`}>
      <Icon size={38} aria-hidden />
      <small>{TEXT[state]}</small>
    </div>
  );
}
