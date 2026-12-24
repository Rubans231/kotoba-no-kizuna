import { useMemo, useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { CHIBI_POSES, chibiKey } from '../../../lib/chibi';
import type { ChibiPose } from '../../../lib/chibi';
import { artSrc } from '../../../lib/artUrl';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { rewardLabel } from '../../../lib/summon/rewards';
import type { Reward } from '../../../lib/summon/rewards';
import type { QualityProfile } from '../../../lib/scene3d/quality';
import { Scene3D } from '../../scene3d/Scene3D';
import type { BoardParams } from '../../scene3d/scenes/board';

const loadBoard = () => import('../../scene3d/scenes/board').then((m) => m.boardScene);

export interface BoardFx {
  roll: BoardParams['roll'];
  landing: BoardParams['landing'];
  modified: number;
}

/** The Standard Summon's board in 3D. What happens on it comes in as `fx`; the page keeps the game. */
export function Board3D({ quality, tiles, position, generous, characterId, displayName, pose, fx, onFail }: {
  quality: QualityProfile;
  tiles: Reward[];
  position: number;
  generous: boolean;
  characterId: string;
  displayName: string;
  pose: ChibiPose;
  fx: BoardFx;
  onFail: () => void;
}) {
  const assets = useBoundStore((s) => s.generatedAssets);
  const art = useCompanionArt(characterId);
  const [hover, setHover] = useState<number | null>(null);
  const poses = useMemo(() => {
    const drawn: Partial<Record<ChibiPose, string>> = {};
    for (const p of CHIBI_POSES) {
      const src = artSrc(assets[chibiKey(characterId, p)]);
      if (src) drawn[p] = src;
    }
    return drawn;
  }, [assets, characterId]);
  const face = art.avatar ?? art.sprite;
  const params = useMemo<BoardParams>(
    () => ({ tiles, position, generous, pose, pawn: { poses, face }, landmark: face, landmarkName: displayName, roll: fx.roll, landing: fx.landing, modified: fx.modified, onHover: setHover }),
    [tiles, position, generous, pose, poses, face, displayName, fx],
  );
  return (
    <div className={`board3d ${generous ? 'board3d--generous' : ''}`} role="group" aria-label="The summon board">
      <Scene3D quality={quality} load={loadBoard} params={params} options={{ clearColor: null, idleFps: 24, fov: 40 }} onFail={onFail} />
      <p className="sr-only" aria-live="polite">
        On tile {position + 1} of {tiles.length}: {rewardLabel(tiles[position])}
      </p>
      {hover !== null && tiles[hover] && (
        <div className="board3d__tip">
          {hover === 0 ? 'Start: ' : ''}
          {rewardLabel(tiles[hover])}
        </div>
      )}
    </div>
  );
}
