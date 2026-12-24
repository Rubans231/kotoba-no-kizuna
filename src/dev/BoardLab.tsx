import { useEffect, useState } from 'react';
import { newBoard } from '../lib/board';
import { featuredNow, walkPose } from '../lib/chibi';
import type { ChibiPose } from '../lib/chibi';
import { rewardRarity } from '../lib/summon/rewards';
import { today } from '../lib/today';
import { Board3D } from '../features/gacha/components/Board3D';
import type { BoardFx } from '../features/gacha/components/Board3D';
import { use3d } from '../features/scene3d/use3d';
import '../features/gacha/components/gacha.css';

/** The 3D board on its own, driven by buttons or by `window.boardLab` (for scripted screenshots). */
export function BoardLab() {
  const q = use3d();
  const featured = featuredNow(today());
  const [board, setBoard] = useState(() => newBoard(7));
  const [position, setPosition] = useState(0);
  const [pose, setPose] = useState<ChibiPose>('idle');
  const [fx, setFx] = useState<BoardFx>({ roll: null, landing: null, modified: 0 });
  const api = {
    roll: (die: number, fast = false) => setFx((f) => ({ ...f, roll: { id: Date.now() + Math.random(), die, fast } })),
    step: (k = 0) => {
      setPose(walkPose(k));
      setPosition((p) => (p + 1) % 24);
    },
    land: () => {
      setPose('jump');
      setFx((f) => ({ ...f, landing: { id: Date.now() + Math.random(), rarity: rewardRarity(board.tiles[position]) } }));
    },
    landAs: (rarity: 3 | 4 | 5 | null) => setFx((f) => ({ ...f, landing: { id: Date.now() + Math.random(), rarity } })),
    modify: () => {
      setBoard((b) => ({ ...newBoard(b.seed + 1), generous: true }));
      setFx((f) => ({ ...f, modified: f.modified + 1 }));
    },
    goto: (p: number) => setPosition(p),
    pose: (p: ChibiPose) => setPose(p),
  };
  useEffect(() => {
    (window as unknown as { boardLab: typeof api }).boardLab = api;
  });
  if (!q) return <p>3D is off.</p>;
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button className="btn" onClick={() => api.roll(1 + Math.floor(Math.random() * 6))}>Throw</button>
        <button className="btn" onClick={() => api.step()}>Step</button>
        <button className="btn" onClick={api.land}>Land</button>
        <button className="btn" onClick={api.modify}>Modify</button>
      </div>
      <div className="gacha__stage gacha__stage--3d" style={{ maxWidth: 860 }}>
        <Board3D quality={q} tiles={board.tiles} position={position} generous={board.generous} characterId={featured.characterId} displayName={featured.displayName} pose={pose} fx={fx} onFail={() => {}} />
      </div>
    </div>
  );
}
