import type { Annotation } from '../../core/types/chat';

const NONE: Annotation[] = [];

let indexed: Annotation[] | null = null;
let byMessage = new Map<string, Annotation[]>();

/**
 * The explained passages of one message. Every bubble asks on every store
 * update, so the list is grouped by message once, again only when the
 * store's list changes (it is replaced, never changed in place), and each
 * answer is a lookup instead of a pass over all of them.
 */
export function annotationsOf(all: Annotation[], messageId: string): Annotation[] {
  if (all !== indexed) {
    byMessage = new Map();
    for (const annotation of all) {
      const mine = byMessage.get(annotation.messageId);
      if (mine) mine.push(annotation);
      else byMessage.set(annotation.messageId, [annotation]);
    }
    indexed = all;
  }
  return byMessage.get(messageId) ?? NONE;
}
