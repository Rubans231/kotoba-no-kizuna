/**
 * The Random banner's game: a drinking duel with the character you would win,
 * after Drunken Goddess Reflux. Three glasses a round; you pick one blind, she
 * picks one of the others; a strong glass hits whoever drinks it. Whoever is
 * first at 100 passes out. Cards (peek, ward, swap) and rules that bend as you
 * both get drunker change what happens.
 *
 * The banner's odds are fixed (src/lib/randomBanner.ts), so who wins is decided
 * before the first glass (`fate`), and the game is played to arrive there:
 * where the glasses are is settled when you pick (never before, except what a
 * peek showed, which stays true), and the cards only change how long it takes.
 * Nothing here changes the odds, and the docs say so.
 */
export type Side = 'you' | 'her';
export type Card = 'peek' | 'ward' | 'swap';
export type Bend = 'chaser' | 'shuffle' | 'lastOrders';

export const PASS_OUT = 100;
export const START_CAP = 7;
export const MAX_CAP = 12;
export const START_HAND: readonly Card[] = ['peek', 'ward', 'swap'];

export const BEND_AT: Record<Bend, { side: 'either' | Side; drunk: number }> = {
  /** Strong glasses are a quarter stronger. */
  chaser: { side: 'either', drunk: 30 },
  /** She shuffles the glasses. */
  shuffle: { side: 'her', drunk: 40 },
  /** No more cards. */
  lastOrders: { side: 'either', drunk: 70 },
};

export interface Game {
  /** Who wins. */
  fate: Side;
  drunk: Record<Side, number>;
  round: number;
  /** The round by which the loser must have been hit, grown by cards that spare them. */
  cap: number;
  hand: Card[];
  /** What a peek showed this round: a glass and what is in it. */
  peeked: { glass: number; dose: number } | null;
  bends: Bend[];
  loser: Side | null;
}

export type BarEvent =
  | { kind: 'pick'; who: Side; glass: number }
  | { kind: 'drink'; who: Side; dose: number; strong: boolean }
  | { kind: 'ward' }
  | { kind: 'swap' }
  | { kind: 'spared'; who: Side }
  | { kind: 'holds'; who: Side }
  | { kind: 'cornered' }
  | { kind: 'bend'; bend: Bend }
  | { kind: 'out'; who: Side };

export interface RoundResult {
  game: Game;
  /** What was in each glass. */
  doses: [number, number, number];
  yours: number;
  hers: number;
  events: BarEvent[];
}

export const otherSide = (side: Side): Side => (side === 'you' ? 'her' : 'you');
export const isStrong = (dose: number) => dose >= 20;

export function newGame(fate: Side): Game {
  return { fate, drunk: { you: 0, her: 0 }, round: 0, cap: START_CAP, hand: [...START_HAND], peeked: null, bends: [], loser: null };
}

const weak = (random: () => number) => 3 + Math.floor(random() * 7);
const strong = (random: () => number, bends: Bend[]) => Math.round((28 + Math.floor(random() * 11)) * (bends.includes('chaser') ? 1.25 : 1));

export const cardsLocked = (game: Game) => game.bends.includes('lastOrders');
export const canUse = (game: Game, card: Card) => game.hand.includes(card) && !cardsLocked(game) && game.loser === null;

/** Which rules are bent at these levels. */
export function bendsFor(drunk: Record<Side, number>): Bend[] {
  return (Object.keys(BEND_AT) as Bend[]).filter((bend) => {
    const { side, drunk: at } = BEND_AT[bend];
    return side === 'either' ? Math.max(drunk.you, drunk.her) >= at : drunk[side] >= at;
  });
}

/** Looks into a glass. What it shows stays true when the round is played. */
export function peek(game: Game, glass: number, random: () => number): { game: Game; dose: number } {
  if (!canUse(game, 'peek') || game.peeked) throw new Error("You can't peek now.");
  const dose = random() < 1 / 3 ? strong(random, game.bends) : weak(random);
  return { game: { ...game, hand: game.hand.filter((c) => c !== 'peek'), peeked: { glass, dose } }, dose };
}

/** Whether the loser has to be hit now, to be out by the cap. */
function mustHit(game: Game): boolean {
  const loser = otherSide(game.fate);
  const left = game.cap - game.round;
  return left <= 1 || Math.ceil((PASS_OUT - game.drunk[loser]) / 28) >= left;
}

/**
 * Plays a round: `pick` is the glass you take (0, 1 or 2); `ward` and `swap` are the
 * cards you play with it. She picks hers, the glasses are settled, both drink.
 */
export function playRound(game: Game, pick: number, armed: { ward?: boolean; swap?: boolean }, random: () => number = Math.random): RoundResult {
  if (game.loser) throw new Error('The game is over.');
  const events: BarEvent[] = [];
  const winner = game.fate;
  const loser = otherSide(winner);
  const ward = Boolean(armed.ward) && canUse(game, 'ward');
  const swap = Boolean(armed.swap) && canUse(game, 'swap');
  const others = [0, 1, 2].filter((g) => g !== pick);
  const forced = mustHit(game);
  const last = game.cap - game.round <= 1;
  let cap = game.cap;

  // Who the strong glass is meant for.
  let target: Side | 'none';
  if (forced) target = loser;
  else {
    const r = random();
    target = r < 0.35 ? loser : r < 0.55 && game.drunk[winner] + 38 < 95 ? winner : 'none';
  }

  // What a peek showed stays true.
  const seen = game.peeked;
  const seenStrong = seen && isStrong(seen.dose);
  const spare = () => {
    if (target === loser) cap = Math.min(MAX_CAP, cap + 1);
    target = 'none';
  };
  if (seen && seenStrong && seen.glass === pick) target = 'you';
  else if (seen && seenStrong && target !== 'you') {
    // It sits in a glass nobody is made to drink, unless she is cornered.
    if (forced && loser === 'her') {
      target = 'her';
      events.push({ kind: 'cornered' });
    } else target = 'none';
  }
  if (seen && !seenStrong && seen.glass === pick && target === 'you') {
    events.push({ kind: 'spared', who: 'you' });
    spare();
  }
  if (ward && target === 'you') {
    events.push({ kind: 'spared', who: 'you' });
    spare();
  }
  if (ward) events.push({ kind: 'ward' });

  // Where the strong glass is, and which one she takes.
  let strongAt: number;
  let hers: number;
  if (target === 'you') {
    strongAt = pick;
    hers = others[Math.floor(random() * 2)];
  } else if (target === 'her') {
    strongAt = seen && seenStrong && others.includes(seen.glass) ? seen.glass : others[Math.floor(random() * 2)];
    hers = strongAt;
  } else {
    // Nobody drinks it: it is the glass that is left, and she takes the other.
    const free = seen && seenStrong && others.includes(seen.glass) ? seen.glass : seen && !seenStrong && others.includes(seen.glass) ? others.find((g) => g !== seen.glass)! : others[Math.floor(random() * 2)];
    strongAt = free;
    hers = others.find((g) => g !== free)!;
  }
  events.push({ kind: 'pick', who: 'her', glass: hers });

  const doses: [number, number, number] = [0, 0, 0];
  for (const g of [0, 1, 2]) doses[g] = g === strongAt ? strong(random, game.bends) : weak(random);
  if (seen) doses[seen.glass] = seen.dose;
  // A weak glass she is shown to hold can't be the strong one: peek decided that above.
  let yours = doses[pick];
  let herDose = doses[hers];
  if (ward) yours = Math.min(yours, 9);

  if (swap && target !== 'none') {
    events.push({ kind: 'swap' });
    [yours, herDose] = [herDose, yours];
    target = otherSide(target);
    if (target !== loser && !forced) cap = Math.min(MAX_CAP, cap + 1);
  } else if (swap) events.push({ kind: 'swap' });

  // The last glass is lethal if it has to be.
  const lethal = (side: Side) => last && side === loser && target === side;
  if (lethal('you')) yours = Math.max(yours, PASS_OUT - game.drunk.you);
  if (lethal('her')) herDose = Math.max(herDose, PASS_OUT - game.drunk.her);
  // The winner holds on, always.
  if (winner === 'you' && game.drunk.you + yours >= PASS_OUT) {
    yours = PASS_OUT - 1 - game.drunk.you;
    events.push({ kind: 'holds', who: 'you' });
  }
  if (winner === 'her' && game.drunk.her + herDose >= PASS_OUT) {
    herDose = PASS_OUT - 1 - game.drunk.her;
    events.push({ kind: 'holds', who: 'her' });
  }
  events.push({ kind: 'drink', who: 'you', dose: yours, strong: isStrong(yours) });
  events.push({ kind: 'drink', who: 'her', dose: herDose, strong: isStrong(herDose) });

  // The meter stops at the top.
  const drunk = { you: Math.min(PASS_OUT, game.drunk.you + yours), her: Math.min(PASS_OUT, game.drunk.her + herDose) };
  const bends = bendsFor(drunk);
  for (const bend of bends) if (!game.bends.includes(bend)) events.push({ kind: 'bend', bend });
  const out = drunk[loser] >= PASS_OUT ? loser : null;
  if (out) events.push({ kind: 'out', who: out });
  const next: Game = {
    ...game,
    drunk,
    bends,
    cap,
    round: game.round + 1,
    peeked: null,
    hand: game.hand.filter((c) => !(c === 'ward' && ward) && !(c === 'swap' && swap)),
    loser: out,
  };
  return { game: next, doses, yours, hers: herDose, events };
}
