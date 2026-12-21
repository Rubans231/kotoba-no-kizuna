import { describe, expect, it } from 'vitest';
import { bendsFor, canUse, isStrong, newGame, peek, playRound, PASS_OUT } from './barGame';
import type { Card, Game, Side } from './barGame';

/** A seeded random, so that a failure can be replayed. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A player who picks and plays cards at random. */
function play(fate: Side, seed: number): { game: Game; rounds: number; peeksKept: boolean } {
  const random = rng(seed);
  let game = newGame(fate);
  let peeksKept = true;
  while (!game.loser && game.round < 30) {
    if (canUse(game, 'peek') && random() < 0.5) {
      const glass = Math.floor(random() * 3);
      const seen = peek(game, glass, random);
      game = seen.game;
    }
    const pick = Math.floor(random() * 3);
    const seen = game.peeked;
    const result = playRound(game, pick, { ward: random() < 0.4, swap: random() < 0.4 }, random);
    // What a peek showed was in the glass.
    if (seen && result.doses[seen.glass] !== seen.dose) peeksKept = false;
    game = result.game;
  }
  return { game, rounds: game.round, peeksKept };
}

describe('the bar game', () => {
  it('always ends with the one who was meant to lose, whatever the player does', () => {
    for (const fate of ['you', 'her'] as const) {
      for (let seed = 1; seed <= 1500; seed++) {
        const { game, rounds } = play(fate, seed);
        expect(game.loser, `${fate} seed ${seed}`).toBe(fate === 'you' ? 'her' : 'you');
        expect(game.drunk[fate]).toBeLessThan(PASS_OUT);
        expect(game.drunk[game.loser!]).toBeGreaterThanOrEqual(PASS_OUT);
        expect(rounds).toBeLessThanOrEqual(13);
      }
    }
  });

  it('keeps what a peek showed true', () => {
    for (let seed = 1; seed <= 500; seed++) expect(play(seed % 2 ? 'you' : 'her', seed).peeksKept).toBe(true);
  });

  it('is a game of a few rounds, not one', () => {
    const lengths = Array.from({ length: 300 }, (_, i) => play('you', i + 1).rounds);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(2);
    expect(lengths.reduce((a, b) => a + b, 0) / lengths.length).toBeGreaterThan(3.5);
  });

  it('uses up cards, once', () => {
    let game = newGame('you');
    const random = rng(7);
    game = playRound(game, 0, { ward: true }, random).game;
    expect(game.hand).toEqual(['peek', 'swap']);
    expect(canUse(game, 'ward')).toBe(false);
    game = peek(game, 1, random).game;
    expect(() => peek(game, 2, random)).toThrow();
    expect(game.peeked?.glass).toBe(1);
  });

  it('bends the rules as they get drunker, and locks the cards at last orders', () => {
    expect(bendsFor({ you: 10, her: 10 })).toEqual([]);
    expect(bendsFor({ you: 35, her: 10 })).toEqual(['chaser']);
    expect(bendsFor({ you: 10, her: 45 })).toEqual(['chaser', 'shuffle']);
    const late: Game = { ...newGame('you'), drunk: { you: 72, her: 10 }, bends: ['chaser', 'lastOrders'] };
    for (const card of ['peek', 'ward', 'swap'] as Card[]) expect(canUse(late, card)).toBe(false);
  });

  it('puts a strong glass in only one place', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const result = playRound(newGame('you'), seed % 3, {}, rng(seed));
      expect(result.doses.filter(isStrong).length).toBeLessThanOrEqual(1);
    }
  });
});
