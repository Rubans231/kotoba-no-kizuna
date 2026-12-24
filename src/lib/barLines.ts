import type { Bend } from './barGame';

/** What the flash over the bar says when a rule bends. Her lines are in barScript.ts. */
const BENDS: Record<Bend, string> = {
  chaser: 'Chaser! Strong glasses hit a quarter harder now.',
  shuffle: 'Hee hee. Naughty, na. She shuffles the glasses.',
  lastOrders: 'Last orders! No more cards.',
};

export const bendText = (bend: Bend) => BENDS[bend];
