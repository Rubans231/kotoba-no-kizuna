import { useBoundStore } from '../store/useBoundStore';
import type { ChatMessage } from '../core/types/chat';
import { upsertMessage } from './subjectDb';

/** Adds or changes a message, in the store and the database. */
export function putMessage(message: ChatMessage): void {
  useBoundStore.getState().putMessage(message);
  void upsertMessage(message);
}

/** A message as the model reads it, with what it replies to. */
export function textForModel({ text, details }: ChatMessage): string {
  return details.quote ? `(About this part of an earlier message: "${details.quote.text.slice(0, 400)}")\n${text}` : text;
}
