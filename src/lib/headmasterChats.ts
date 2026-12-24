import type { ChatMessage } from '../core/types/chat';
import { HEADMASTER_CONVERSATION } from '../core/types/chat';

/*
 * The headmaster can have many chats. The first is the conversation 'headmaster'
 * (what there was before there could be more); each new one is
 * 'headmaster:<uuid>'. Their messages are kept like any chat, so an old chat
 * can be opened and continued with everything said in it, and what the learner
 * told him in old ones is something he can go by in a new one.
 */

export const isHeadmasterChat = (conversation: string): boolean => conversation === HEADMASTER_CONVERSATION || conversation.startsWith(`${HEADMASTER_CONVERSATION}:`);

export const newChatId = (): string => `${HEADMASTER_CONVERSATION}:${crypto.randomUUID()}`;

export interface ChatSummary {
  id: string;
  title: string;
  messages: number;
  startedAt: string;
  lastAt: string;
}

const TITLE_CHARS = 52;

/** What the learner first said, short. */
export function chatTitle(messages: ChatMessage[], name?: string): string {
  if (name?.trim()) return name.trim();
  const first = messages.find((m) => m.sender === 'player') ?? messages[0];
  const text = (first?.text ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 'New chat';
  return text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS - 1).trimEnd()}…` : text;
}

/** The chats that have something in them, the one talked in last first. */
export function summarizeChats(conversations: Record<string, ChatMessage[]>, names: Record<string, string>): ChatSummary[] {
  return Object.entries(conversations)
    .filter(([id, messages]) => isHeadmasterChat(id) && messages.length > 0)
    .map(([id, messages]) => ({
      id,
      title: chatTitle(messages, names[id]),
      messages: messages.length,
      startedAt: messages[0].createdAt,
      lastAt: messages[messages.length - 1].createdAt,
    }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

const PER_CHAT = 5;
const LINE_CHARS = 170;
const MAX_CHATS = 4;

/**
 * What the learner said in earlier chats, as a reminder of what they want and
 * how they like to learn: the last few of their own messages in each of the
 * latest chats, as much as fits.
 */
export function earlierTalk(conversations: Record<string, ChatMessage[]>, names: Record<string, string>, current: string, maxChars: number): string {
  const lines: string[] = [];
  let left = maxChars;
  for (const chat of summarizeChats(conversations, names).filter((c) => c.id !== current).slice(0, MAX_CHATS)) {
    const said = conversations[chat.id]
      .filter((m) => m.sender === 'player')
      .slice(-PER_CHAT)
      .map((m) => `"${m.text.replace(/\s+/g, ' ').trim().slice(0, LINE_CHARS)}"`);
    if (said.length === 0) continue;
    const block = `- ${chat.lastAt.slice(0, 10)}, "${chat.title}": the learner said ${said.join('; ')}`;
    if (block.length > left) break;
    lines.push(block);
    left -= block.length;
  }
  return lines.join('\n');
}
