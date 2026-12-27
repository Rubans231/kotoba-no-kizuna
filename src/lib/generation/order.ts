/** The order the background generation goes through its groups: the app's, as the player rearranged it. Pure. */

/**
 * All the groups, in the player's order. One the player never placed (new in
 * this version) stays after the one it follows by default.
 */
export function inOrder(groups: string[], preferred: string[]): string[] {
  const order = preferred.filter((group, i) => groups.includes(group) && preferred.indexOf(group) === i);
  groups.forEach((group, i) => {
    if (!order.includes(group)) order.splice(i === 0 ? 0 : order.indexOf(groups[i - 1]) + 1, 0, group);
  });
  return order;
}

/**
 * The order with `group` one place up (-1) or down (1) among those shown, or
 * first of all ('top'). Groups with nothing to make aren't shown, and are passed over.
 */
export function moveGroup(order: string[], shown: string[], group: string, to: -1 | 1 | 'top'): string[] {
  const rest = order.filter((g) => g !== group);
  if (to === 'top') return [group, ...rest];
  const beside = shown[shown.indexOf(group) + to];
  if (!shown.includes(group) || !beside) return order;
  rest.splice(rest.indexOf(beside) + (to === 1 ? 1 : 0), 0, group);
  return rest;
}
