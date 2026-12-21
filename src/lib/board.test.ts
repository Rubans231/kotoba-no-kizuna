import { describe, expect, it } from 'vitest';
import { afterRoll, BOARD_SIZE, GENEROUS_AT, HARD_PITY, makeBoard, newBoard, ringCell, roll, usable } from './board';
import type { BoardState } from './board';

const count = (tiles: BoardState['tiles'], test: (t: BoardState['tiles'][number]) => boolean) => tiles.filter(test).length;
const top = (t: BoardState['tiles'][number]) => t.kind === 'companion' && t.rarity === 5;
const fixed = (value: number) => () => value;

describe('the summon board', () => {
  it('has a reward on every tile, and is the same for the same seed', () => {
    const board = makeBoard(1, false);
    expect(board).toHaveLength(BOARD_SIZE);
    expect(board[0].kind).toBe('shards');
    expect(makeBoard(1, false)).toEqual(board);
    expect(makeBoard(2, false)).not.toEqual(board);
  });

  it('is more generous when generous', () => {
    const ordinary = makeBoard(3, false);
    const generous = makeBoard(3, true);
    expect(count(generous, top)).toBeGreaterThan(count(ordinary, top));
    const companions = (t: BoardState['tiles']) => count(t, (r) => r.kind === 'companion');
    expect(companions(generous)).toBeGreaterThan(companions(ordinary));
    const gems = (t: BoardState['tiles']) => t.flatMap((r) => (r.kind === 'gems' ? [r.amount] : []));
    expect(Math.min(...gems(generous))).toBeGreaterThanOrEqual(Math.max(...gems(ordinary)));
  });

  it('moves the token by the die, around the board', () => {
    const board = { ...newBoard(5), position: 22 };
    const rolled = roll(board, fixed(0.99));
    expect(rolled.die).toBe(6);
    expect(rolled.to).toBe(4);
    expect(afterRoll(board, rolled).position).toBe(4);
    expect(roll(board, fixed(0)).die).toBe(1);
  });

  it('counts rolls without a five-star, and turns generous at the threshold', () => {
    let board = newBoard(7);
    board = { ...board, tiles: board.tiles.map((t) => (top(t) ? { kind: 'gems' as const, amount: 1 } : t)) };
    for (let i = 0; i < GENEROUS_AT - 1; i++) {
      board = afterRoll(board, roll(board, fixed(0.1)));
      expect(board.generous).toBe(false);
    }
    board = afterRoll(board, roll(board, fixed(0.1)));
    expect(board.pity).toBe(GENEROUS_AT);
    expect(board.generous).toBe(true);
    expect(count(board.tiles, top)).toBeGreaterThanOrEqual(3);
    expect(board.tiles).toHaveLength(BOARD_SIZE);
  });

  it('lands on a five-star at the hard pity, whatever the dice would say', () => {
    for (let seed = 0; seed < 25; seed++) {
      const base = newBoard(seed);
      const board: BoardState = { ...base, pity: HARD_PITY - 1, position: seed % BOARD_SIZE };
      const rolled = roll(board, fixed(0.5));
      expect(top(rolled.reward)).toBe(true);
      expect(rolled.forced).toBe(true);
      expect(rolled.die).toBeGreaterThanOrEqual(1);
      expect(rolled.die).toBeLessThanOrEqual(6);
    }
  });

  it('goes back to an ordinary, different board after a five-star, and resets the count', () => {
    const base = { ...newBoard(9), pity: HARD_PITY - 1, generous: true };
    const rolled = roll(base);
    const next = afterRoll(base, rolled);
    expect(next.pity).toBe(0);
    expect(next.generous).toBe(false);
    expect(next.position).toBe(rolled.to);
    expect(next.tiles).not.toEqual(base.tiles);
    expect(count(next.tiles, top)).toBe(1);
  });

  it('gives a free roll to take', () => {
    const base = newBoard(11);
    const at = base.tiles.findIndex((t) => t.kind === 'freeRoll');
    const board = { ...base, position: (at + BOARD_SIZE - 1) % BOARD_SIZE, pity: 0 };
    const next = afterRoll(board, roll(board, fixed(0)));
    expect(next.freeRolls).toBe(1);
  });

  it('only uses a saved board that fits', () => {
    expect(usable(newBoard(1))).toBe(true);
    expect(usable(null)).toBe(false);
    expect(usable({ ...newBoard(1), tiles: [] })).toBe(false);
    expect(usable({ ...newBoard(1), position: 99 })).toBe(false);
  });

  it('lays the tiles round the edge of a square, each cell once, neighbours touching', () => {
    const cells = Array.from({ length: BOARD_SIZE }, (_, i) => ringCell(i));
    expect(new Set(cells.map((c) => `${c.row},${c.col}`)).size).toBe(BOARD_SIZE);
    expect(cells.every((c) => c.row === 0 || c.row === 6 || c.col === 0 || c.col === 6)).toBe(true);
    for (let i = 0; i < BOARD_SIZE; i++) {
      const a = cells[i];
      const b = cells[(i + 1) % BOARD_SIZE];
      expect(Math.abs(a.row - b.row) + Math.abs(a.col - b.col)).toBe(1);
    }
  });
});
