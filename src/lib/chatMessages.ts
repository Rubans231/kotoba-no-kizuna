import { useBoundStore } from '../store/useBoundStore';
import type { ChatMessage } from '../core/types/chat';
import { deleteMessage, upsertMessage } from './subjectDb';
import { describeAttachments } from './media';
import type { PendingMedia } from './media';

/**
 * What was shared with a message, for the model to see once, when it answers.
 * Not kept: later it is only told that something was shared.
 */
const shared = new Map<string, PendingMedia[]>();
export const rememberShared = (messageId: string, items: PendingMedia[]) => void shared.set(messageId, items);
export const sharedWith = (messageId: string): PendingMedia[] => shared.get(messageId) ?? [];

/** Adds or changes a message, in the store and the database. */
export function putMessage(message: ChatMessage): void {
  useBoundStore.getState().putMessage(message);
  void upsertMessage(message);
}

/** Takes a message away, from the store and the database. */
export function removeMessage(message: ChatMessage): void {
  useBoundStore.getState().removeMessage(message.conversationId, message.id);
  void deleteMessage(message.id);
}

/**
 * Recognition is surest with one language at a time; in a sentence that mixes
 * them it can spell the other language in Latin letters, or hear similar words.
 * The model knows the conversation, so it can tell what was meant.
 */
const SPOKEN_NOTE = '(Said aloud and written down by speech recognition: a word may be misheard, and words of another language may be spelled in Latin letters. Read it as what was most likely said.)';

/** A message as the model reads it, with what it replies to and how it was written. */
export function textForModel({ text, details }: ChatMessage): string {
  const notes = [
    details.quote && `(About this part of an earlier message: "${details.quote.text.slice(0, 400)}")`,
    details.spoken && SPOKEN_NOTE,
    describeAttachments(details.attachments),
  ];
  return [...notes.filter(Boolean), text].join('\n');
}
