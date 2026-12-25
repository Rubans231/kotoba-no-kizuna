import type { StateCreator } from 'zustand';
import type { Annotation, ChatMessage, Quote } from '../../core/types/chat';
import type { PendingMedia } from '../../lib/media';

/** What is happening in a conversation. */
export interface ChatActivity {
  /** e.g. "Reading Bayes' theorem"; null while the model writes. */
  status: string | null;
  error: string | null;
  busy: boolean;
}

export const IDLE: ChatActivity = { status: null, error: null, busy: false };

/** Everything is keyed by conversation, so that chats don't mix and survive leaving the page. */
export interface ChatSlice {
  conversations: Record<string, ChatMessage[]>;
  setConversations: (conversations: Record<string, ChatMessage[]>) => void;
  /** Adds the message, or replaces it. */
  putMessage: (message: ChatMessage) => void;
  removeMessage: (conversationId: string, messageId: string) => void;
  removeConversations: (prefix: string) => void;
  /** One conversation, by its exact id. */
  removeConversation: (id: string) => void;
  annotations: Annotation[];
  setAnnotations: (annotations: Annotation[]) => void;
  addAnnotation: (annotation: Annotation) => void;
  drafts: Record<string, string>;
  /** Drafts with words from the microphone in them. */
  spokenDrafts: Record<string, boolean>;
  /** `spoken`: the text came from the microphone. Once it did, the draft stays spoken until it is empty. */
  setDraft: (conversationId: string, text: string, spoken?: boolean) => void;
  /** What the next message replies to. */
  quotes: Record<string, Quote | null>;
  setQuote: (conversationId: string, quote: Quote | null) => void;
  /** Chosen to go with the next message. */
  pending: Record<string, PendingMedia[]>;
  setPending: (conversationId: string, items: PendingMedia[]) => void;
  activity: Record<string, ChatActivity>;
  setActivity: (conversationId: string, activity: Partial<ChatActivity>) => void;
}

export const createChatSlice: StateCreator<ChatSlice> = (set) => ({
  conversations: {},
  setConversations: (conversations) => set({ conversations }),
  putMessage: (message) =>
    set((s) => {
      const messages = s.conversations[message.conversationId] ?? [];
      const exists = messages.some((m) => m.id === message.id);
      return {
        conversations: {
          ...s.conversations,
          [message.conversationId]: exists ? messages.map((m) => (m.id === message.id ? message : m)) : [...messages, message],
        },
      };
    }),
  removeMessage: (conversationId, messageId) =>
    set((s) => {
      const messages = s.conversations[conversationId];
      return messages ? { conversations: { ...s.conversations, [conversationId]: messages.filter((m) => m.id !== messageId) } } : {};
    }),
  removeConversations: (prefix) =>
    set((s) => ({ conversations: Object.fromEntries(Object.entries(s.conversations).filter(([id]) => !id.startsWith(prefix))) })),
  removeConversation: (id) => set((s) => ({ conversations: Object.fromEntries(Object.entries(s.conversations).filter(([key]) => key !== id)) })),
  annotations: [],
  setAnnotations: (annotations) => set({ annotations }),
  addAnnotation: (annotation) => set((s) => ({ annotations: [...s.annotations, annotation] })),
  drafts: {},
  spokenDrafts: {},
  setDraft: (id, text, spoken = false) =>
    set((s) => ({ drafts: { ...s.drafts, [id]: text }, spokenDrafts: { ...s.spokenDrafts, [id]: Boolean(text) && (spoken || Boolean(s.spokenDrafts[id])) } })),
  quotes: {},
  setQuote: (id, quote) => set((s) => ({ quotes: { ...s.quotes, [id]: quote } })),
  pending: {},
  setPending: (id, items) => set((s) => ({ pending: { ...s.pending, [id]: items } })),
  activity: {},
  setActivity: (id, activity) => set((s) => ({ activity: { ...s.activity, [id]: { ...(s.activity[id] ?? IDLE), ...activity } } })),
});
