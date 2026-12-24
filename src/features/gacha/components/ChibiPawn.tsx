import { useBoundStore } from '../../../store/useBoundStore';
import { chibiKey, poseToShow } from '../../../lib/chibi';
import type { ChibiPose } from '../../../lib/chibi';
import { artSrc } from '../../../lib/artUrl';
import { useCompanionArt } from '../../../lib/useCompanionArt';

/**
 * The featured five-star as a chibi, in the pose it is told to. Drawn poses are
 * used as they come from the background queue; until any is drawn her face is the pawn.
 */
export function ChibiPawn({ characterId, pose, hopping = false }: { characterId: string; pose: ChibiPose; hopping?: boolean }) {
  const assets = useBoundStore((s) => s.generatedAssets);
  const art = useCompanionArt(characterId);
  const shown = poseToShow(pose, (p) => Boolean(assets[chibiKey(characterId, p)]));
  const src = shown ? artSrc(assets[chibiKey(characterId, shown)]) : null;
  const face = art.avatar ?? art.sprite;
  return (
    <div className={`pawn pawn--${pose} ${hopping ? 'pawn--hop' : ''}`} aria-hidden>
      {src ? <img className="pawn__img" src={src} alt="" draggable={false} /> : face ? <img className="pawn__face" src={face} alt="" draggable={false} /> : <span className="pawn__glyph">♟️</span>}
      <i className="pawn__shadow" />
    </div>
  );
}
