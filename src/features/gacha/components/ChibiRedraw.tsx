import { useBoundStore } from '../../../store/useBoundStore';
import { CHIBI_POSES, chibiKey } from '../../../lib/chibi';
import type { ChibiPose } from '../../../lib/chibi';
import { artSrc } from '../../../lib/artUrl';
import { CHIBI_FRAMES, chibiLabel, redrawChibi } from '../../../lib/generation/chibiFrames';
import { RedrawPanel } from '../../art/components/RedrawPanel';

const POSE_NAME: Record<ChibiPose, string> = { idle: 'Standing', walkA: 'Step (left)', walkB: 'Step (right)', jump: 'Jump', cheer: 'Cheer', dizzy: 'Dizzy' };

/** The pawn's poses, each with Redraw: a chibi that came out wrong (two heads, say) is drawn again. */
export function ChibiRedraw({ characterId, name, disabled }: { characterId: string; name: string; disabled?: boolean }) {
  const assets = useBoundStore((s) => s.generatedAssets);
  const generation = useBoundStore((s) => s.generation);
  const items = CHIBI_POSES.map((pose) => {
    const src = artSrc(assets[chibiKey(characterId, pose)]);
    return {
      key: pose,
      name: POSE_NAME[pose],
      picture: src ? <img src={src} alt="" draggable={false} /> : null,
      busy: generation.running && generation.group === CHIBI_FRAMES && generation.current === chibiLabel(characterId, pose),
    };
  });
  return (
    <RedrawPanel
      className="redraw--board"
      label="Redraw chibi"
      title={`${name}'s chibi`}
      hint="Came out wrong, with two heads say? Redraw it: it is drawn again in the background."
      items={items}
      onRedraw={(pose) => void redrawChibi(characterId, [pose as ChibiPose])}
      onRedrawAll={() => void redrawChibi(characterId)}
      disabled={disabled}
    />
  );
}
