import type { CSSProperties } from 'react';
import { ringCell } from '../../lib/board';
import { rewardGlyph, rewardLabel, rewardRarity } from '../../lib/summon/rewards';
import type { Reward } from '../../lib/summon/rewards';
import type { ReactNode } from 'react';

/** A short mark on a tile, besides its glyph. */
function mark(reward: Reward): string {
  switch (reward.kind) {
    case 'gems':
    case 'shards':
      return String(reward.amount);
    case 'companion':
      return '★'.repeat(reward.rarity);
    case 'freeRoll':
      return 'free';
    default:
      return '';
  }
}

/** The board: its tiles round the edge of a square, with the token on one. `center` fills the middle. */
export function BoardView({ tiles, position, center, generous = false, size = 'normal', pawn, tilt = false, modified = false }: { tiles: Reward[]; position: number; center?: ReactNode; generous?: boolean; pawn?: ReactNode; tilt?: boolean; modified?: boolean; size?: 'normal' | 'small' }) {
  return (
    <div className={`board-stage ${tilt ? 'board-stage--tilt' : ''}`}>
    <div className={`board board--${size} ${generous ? 'board--generous' : ''} ${modified ? 'board--modified' : ''}`} role="group" aria-label="The summon board">
      {tiles.map((reward, i) => {
        const { row, col } = ringCell(i);
        const rarity = rewardRarity(reward);
        return (
          <div
            key={i}
            className={`board__tile board__tile--${reward.kind} ${rarity ? `board__tile--r${rarity}` : ''} ${i === position ? 'board__tile--here' : ''} ${i === 0 ? 'board__tile--start' : ''}`}
            style={{ gridRow: row + 1, gridColumn: col + 1 } as CSSProperties}
            title={`${i === 0 ? 'Start: ' : ''}${rewardLabel(reward)}`}
          >
            <span className="board__glyph" aria-hidden>{rewardGlyph(reward)}</span>
            <small>{i === 0 ? 'start' : mark(reward)}</small>
            {i === position && !pawn && <span className="board__token" aria-label="You are here">♟️</span>}
          </div>
        );
      })}
      {center && <div className="board__center">{center}</div>}
      {pawn && (
        <div className="board__pawn" style={{ left: `${((ringCell(position).col + 0.5) / 7) * 100}%`, top: `${((ringCell(position).row + 0.5) / 7) * 100}%` }}>
          {pawn}
        </div>
      )}
    </div>
    </div>
  );
}
