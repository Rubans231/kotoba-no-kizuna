import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { Annotation, ChatMessage } from '../core/types/chat';
import { LANGUAGE_NAMES } from '../core/types/subject';
import type { Subject } from '../core/types/subject';
import { inLanguage } from './immersion';
import { parseModelJson } from './modelJson';
import { insertAnnotation } from './subjectDb';
import { plainMath } from './text/plainMath';
import { sentenceAt } from './text/japanese';

/** How much of the message around the passage the model sees. */
const SURROUNDING_CHARS = 1200;

/**
 * Has the model explain part of a message where it stands. The result is kept,
 * and shown whenever the passage is hovered.
 */
export async function explainPassage(message: Pick<ChatMessage, 'id' | 'text'>, start: number, end: number, subject: Subject | undefined): Promise<Annotation> {
  const existing = useBoundStore.getState().annotations.find((a) => a.messageId === message.id && a.start === start && a.end === end);
  if (existing) return existing;

  const passage = message.text.slice(start, end);
  const from = Math.max(0, start - SURROUNDING_CHARS / 2);
  const around = message.text.slice(from, end + SURROUNDING_CHARS / 2);
  const language = subject?.language ? LANGUAGE_NAMES[subject.language] : undefined;
  const foreign = language !== undefined && inLanguage(passage, subject!.language);
  const raw = await invoke<string>('explain_text', {
    systemPrompt: `A learner of ${subject?.name ?? 'several subjects'} (level: ${subject?.level || 'beginner'}) asks about a passage in a chat message. Reply with only this JSON: {"meaning": "", "context": ""}
- meaning: ${foreign ? 'a natural English translation of the passage, as it is meant here' : 'what the passage means here, in one plain English sentence'}.
- context: 2 to 4 sentences in English. ${
      foreign
        ? `Say why it is put this way here: grammar, politeness or nuance, and what a plainer version would be. You may quote ${language}.`
        : 'Give the background needed to understand it, and an example if it helps.'
    }
Explain only the passage, not the rest of the message.`,
    text: `Message: ${around}\n\nPassage: ${passage}`,
  });
  const parsed = parseModelJson<{ meaning: string; context: string }>(raw);
  const annotation: Annotation = {
    id: crypto.randomUUID(),
    messageId: message.id,
    start,
    end,
    meaning: plainMath(parsed.meaning).trim(),
    context: plainMath(parsed.context).trim(),
    createdAt: new Date().toISOString(),
  };
  useBoundStore.getState().addAnnotation(annotation);
  void insertAnnotation(annotation);
  return annotation;
}

/** The sentence a passage is from, for the notes of a card. */
export function sentenceOf(message: Pick<ChatMessage, 'text'>, position: number): string {
  const { start, end } = sentenceAt(message.text, position);
  return message.text.slice(start, end);
}
