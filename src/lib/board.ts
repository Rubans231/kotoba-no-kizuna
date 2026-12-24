import { seeded } from './shop';
import { REWARD_ITEMS } from './summon/rewards';
import type { Reward } from './summon/rewards';

/**
 * The board of the Standard Summon. A roll of the dice moves the token, and
 * the tile it lands on is the reward. The board is kept between visits, and
 * the player can see every tile ahead. Rolling with no five-star for a while
 * makes the board more generous; a five-star makes it ordinary again.
 */
export const BOARD_SIZE = 24;
/** Rolls without a five-star after which the board becomes generous. */
export const GENEROUS_AT = 5;
/** Rolls without a five-star after which the next roll lands on one. */
export const HARD_PITY = 10;
/** What a roll costs, in gems. */
export const ROLL_COST = 100;

export interface BoardState {
  tiles: Reward[];
  position: number;
  /** Rolls since the last five-star. */
  pity: number;
  generous: boolean;
  /** Rolls that cost nothing. */
  freeRolls: number;
  /** Makes the next board different from this one. */
  seed: number;
}

/** What is on a board, by how generous it is: [companion 5, 4, 3, item, gems, shards, free roll]. */
const MIX = {
  ordinary: { c5: 1, c4: 2, c3: 5, item: 4, gems: 5, shards: 4, free: 2 },
  generous: { c5: 3, c4: 4, c3: 5, item: 4, gems: 3, shards: 2, free: 2 },
} as const;

export function makeBoard(seed: number, generous: boolean): Reward[] {
  const random = seeded(`board:${seed}:${generous}`);
  const mix = MIX[generous ? 'generous' : 'ordinary'];
  const scale = generous ? 2 : 1;
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const tiles: Reward[] = [];
  for (let i = 0; i < mix.c5; i++) tiles.push({ kind: 'companion', rarity: 5 });
  for (let i = 0; i < mix.c4; i++) tiles.push({ kind: 'companion', rarity: 4 });
  for (let i = 0; i < mix.c3; i++) tiles.push({ kind: 'companion', rarity: 3 });
  for (let i = 0; i < mix.item; i++) tiles.push({ kind: 'item', itemId: pick(REWARD_ITEMS).id });
  for (let i = 0; i < mix.gems; i++) tiles.push({ kind: 'gems', amount: pick([30, 40, 50, 60]) * scale });
  for (let i = 0; i < mix.shards; i++) tiles.push({ kind: 'shards', amount: pick([5, 8, 10, 12]) * scale });
  for (let i = 0; i < mix.free; i++) tiles.push({ kind: 'freeRoll' });
  // Shuffled, with the start tile first.
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return [{ kind: 'shards', amount: 5 * scale }, ...tiles];
}

export function newBoard(seed = Math.floor(Math.random() * 1e9)): BoardState {
  return { tiles: makeBoard(seed, false), position: 0, pity: 0, generous: false, freeRolls: 0, seed };
}

const isTop = (reward: Reward) => reward.kind === 'companion' && reward.rarity === 5;
const wrap = (n: number) => ((n % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;

/** The number a die must show to land on a five-star within reach, if there is one. */
function topWithinReach(tiles: Reward[], position: number): number | null {
  for (let die = 1; die <= 6; die++) if (isTop(tiles[wrap(position + die)])) return die;
  return null;
}

/** The tiles, with a five-star within reach of `position` (swapped in if none was). */
function withTopInReach(tiles: Reward[], position: number, seed: number): Reward[] {
  if (topWithinReach(tiles, position) !== null) return tiles;
  const from = tiles.findIndex(isTop);
  if (from < 0) return tiles;
  const to = wrap(position + 1 + (seed % 6));
  const next = [...tiles];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export interface Roll {
  die: number;
  /** The tile it ends on. */
  to: number;
  reward: Reward;
  /** The die was set to a five-star, by pity. */
  forced: boolean;
  /** The tiles at the moment of the roll, which may have had a five-star moved within reach. */
  tiles: Reward[];
}

/** Rolls the die for a board. `random` is Math.random or a seeded one. */
export function roll(board: BoardState, random: () => number = Math.random): Roll {
  const forced = board.pity + 1 >= HARD_PITY;
  const tiles = forced ? withTopInReach(board.tiles, board.position, board.seed) : board.tiles;
  const die = (forced ? topWithinReach(tiles, board.position) : null) ?? 1 + Math.floor(random() * 6);
  const to = wrap(board.position + die);
  return { die, to, reward: tiles[to], forced: forced && isTop(tiles[to]), tiles };
}

/** The board after a roll: the token moved, and the board made more or less generous. */
export function afterRoll(board: BoardState, rolled: Roll): BoardState {
  const next: BoardState = { ...board, tiles: rolled.tiles, position: rolled.to };
  if (rolled.reward.kind === 'freeRoll') next.freeRolls += 1;
  if (isTop(rolled.reward)) {
    // Ordinary again, and different.
    const seed = board.seed + 1;
    return { ...next, pity: 0, generous: false, seed, tiles: makeBoard(seed, false) };
  }
  next.pity = board.pity + 1;
  if (next.pity >= GENEROUS_AT && !board.generous) {
    const seed = board.seed + 1;
    return { ...next, generous: true, seed, tiles: withTopInReach(makeBoard(seed, true), next.position, seed) };
  }
  return next;
}

/** Whether a saved board can be used as it is. */
export function usable(board: BoardState | null | undefined): board is BoardState {
  return Boolean(board && Array.isArray(board.tiles) && board.tiles.length === BOARD_SIZE && board.position >= 0 && board.position < BOARD_SIZE);
}

/**
 * Where tile `index` is on a square of 7 by 7, going round its edge clockwise
 * from the top left corner: 24 tiles.
 */
export function ringCell(index: number): { row: number; col: number } {
  const i = wrap(index);
  if (i <= 6) return { row: 0, col: i };
  if (i <= 12) return { row: i - 6, col: 6 };
  if (i <= 18) return { row: 6, col: 18 - i };
  return { row: 24 - i, col: 0 };
}
