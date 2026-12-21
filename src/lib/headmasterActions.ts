import { useBoundStore } from '../store/useBoundStore';
import { isHeadmasterChat, newChatId } from './headmasterChats';
import { changeSettings } from './settings';
import { deleteConversation } from './subjectDb';

/** The chat the headmaster page shows. */
export const currentHeadmasterChat = (): string => useBoundStore.getState().settings.headmaster.current;

function select(current: string): void {
  changeSettings({ headmaster: { ...useBoundStore.getState().settings.headmaster, current } });
}

/**
 * A fresh chat, without anything said so far in it: for a new subject, say.
 * The old one is kept. If the one open is empty already, it is the new chat.
 */
export function newHeadmasterChat(): void {
  const { conversations } = useBoundStore.getState();
  if ((conversations[currentHeadmasterChat()] ?? []).length === 0) return;
  select(newChatId());
}

/** Goes back to an old chat, to continue it. */
export function openHeadmasterChat(id: string): void {
  if (isHeadmasterChat(id)) select(id);
}

export function renameHeadmasterChat(id: string, name: string): void {
  const { headmaster } = useBoundStore.getState().settings;
  const names = { ...headmaster.names };
  if (name.trim()) names[id] = name.trim().slice(0, 80);
  else delete names[id];
  changeSettings({ headmaster: { ...headmaster, names } });
}

/** Throws a chat away for good. If it was the one open, a fresh one opens. */
export async function deleteHeadmasterChat(id: string): Promise<void> {
  if (!isHeadmasterChat(id)) return;
  const store = useBoundStore.getState();
  store.removeConversation(id);
  const { headmaster } = store.settings;
  const names = { ...headmaster.names };
  delete names[id];
  changeSettings({ headmaster: { current: headmaster.current === id ? newChatId() : headmaster.current, names } });
  await deleteConversation(id);
}
