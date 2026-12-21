import type { BarEvent, Bend, Side } from './barGame';
import type { Expression } from '../core/types/expression';

/** What the one across the bar says and how she looks, for what just happened. */
const pick = <T,>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)];

export interface Reaction {
  say: string;
  mood: Expression;
}

const LINES = {
  start: ['Hee hee. Three glasses, one of them bites. Pick one, darling.', 'Sit down. Whoever sicks up first loses their soul.', "Ooh, you actually came. Let's see how long you last."],
  youHit: ["Oh? That one was strong, wasn't it~", 'Careful, careful. You are looking a little green.', 'Bottoms up, and then some. Hee hee.'],
  herHit: ['Ngh... that was cheating. Do it again.', "It's... fine. I'm fine. I only just started.", 'Who put THAT in my glass?!'],
  bothSafe: ['Nothing yet. How dull.', 'Mm, sweet. Pick again.', "Still on your feet? Let's raise the stakes."],
  youDodge: ["You looked at it, didn't you. Naughty, na.", 'Lucky. This time.'],
  swap: ['You swapped them?! You little...', 'Hee hee. A sneaky one.'],
  ward: ['Water in your glass? How very sober of you.'],
  holds: ["I'm not done. Not yet.", 'Hic. Pour me another.'],
  youOut: ['Ahh, there you go. Your soul is mine~', 'Night night, darling.'],
  herOut: ['No... how...? You win. Take me, then.', 'Hic... you really did it. I yield.'],
  cornered: ['The only glass left is... that one?'],
} as const;

const BENDS: Record<Bend, string> = {
  chaser: 'Chaser! Strong glasses hit a quarter harder now.',
  shuffle: 'Hee hee. Naughty, na. She shuffles the glasses.',
  lastOrders: 'Last orders! No more cards.',
};

export const bendText = (bend: Bend) => BENDS[bend];

export function start(random: () => number = Math.random): Reaction {
  return { say: pick([...LINES.start], random), mood: 'happy' };
}

/** The reaction to a round's events: the most telling one wins. */
export function react(events: BarEvent[], random: () => number = Math.random): Reaction {
  const has = (kind: BarEvent['kind']) => events.find((e) => e.kind === kind);
  const out = events.find((e): e is Extract<BarEvent, { kind: 'out' }> => e.kind === 'out');
  if (out) return out.who === 'you' ? { say: pick([...LINES.youOut], random), mood: 'happy' } : { say: pick([...LINES.herOut], random), mood: 'sad' };
  const drinks = events.filter((e): e is Extract<BarEvent, { kind: 'drink' }> => e.kind === 'drink');
  const hit = (who: Side) => drinks.some((d) => d.who === who && d.strong);
  if (has('swap') && (hit('you') || hit('her'))) return { say: pick([...LINES.swap], random), mood: hit('her') ? 'annoyed' : 'embarrassed' };
  if (hit('her')) return { say: has('cornered') ? pick([...LINES.cornered], random) : pick([...LINES.herHit], random), mood: 'annoyed' };
  if (hit('you')) return { say: pick([...LINES.youHit], random), mood: 'happy' };
  if (has('holds')) return { say: pick([...LINES.holds], random), mood: 'embarrassed' };
  if (has('ward')) return { say: pick([...LINES.ward], random), mood: 'thinking' };
  if (events.some((e) => e.kind === 'spared')) return { say: pick([...LINES.youDodge], random), mood: 'surprised' };
  return { say: pick([...LINES.bothSafe], random), mood: 'neutral' };
}
