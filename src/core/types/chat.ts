import type { Correction, VocabIntroduced } from './companion';
import type { Expression } from './expression';

export interface Source {
  title: string;
  /** Empty for the player's own material. */
  url: string;
}

export interface Quote {
  messageId: string;
  text: string;
}

/** Something the model wants to create. Nothing happens until the player accepts. */
export type Proposal = { id: string; status: 'open' | 'accepted' | 'declined' } & (
  | { type: 'subject'; name: string; description: string; level: string; topics: string[]; language: string }
  | { type: 'cards'; subjectId: string; cards: { front: string; reading: string; back: string; notes: string }[] }
  | { type: 'material'; subjectId: string; title: string; url: string; text: string }
);

/** Something the player shared with a message. Only a small thumbnail is kept, not the file. */
export interface Attachment {
  kind: 'image' | 'audio' | 'video' | 'text';
  name: string;
  /** A small picture, as a data URL: the image itself, or a frame of the video. */
  thumb?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: 'player' | 'companion';
  text: string;
  translation: string;
  details: {
    vocab?: VocabIntroduced[];
    quote?: Quote;
    /** How it is said, in words, for the voice. */
    delivery?: string;
    /** The player said it, and speech recognition wrote it down. */
    spoken?: boolean;
    /** Not said by the player: a note of what is happening (silence, coming back), for the model only (src/lib/autoTalk.ts). */
    hidden?: boolean;
    /** The face the companion made while saying it. */
    expression?: Expression;
    sources?: Source[];
    proposals?: Proposal[];
    /** Pictures, sound or files the player shared. */
    attachments?: Attachment[];
    /** What was wrong in it, put right by the companion who answered (player messages only). */
    corrections?: Correction[];
    /** Earlier mistakes this message got right: the right forms, whose cards left the deck (player messages only). */
    mastered?: string[];
  };
  createdAt: string;
}

/** An explanation of part of a message. */
export interface Annotation {
  id: string;
  messageId: string;
  start: number;
  end: number;
  meaning: string;
  context: string;
  createdAt: string;
}

export const HEADMASTER_CONVERSATION = 'headmaster';

/** Every companion has a separate chat for each subject. */
export function conversationId(subjectId: string, instanceId: string): string {
  return `${subjectId}:${instanceId}`;
}
