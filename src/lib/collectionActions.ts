import { useBoundStore } from '../store/useBoundStore';
import { COLLECTION_LIMIT, copiesOf, firstChatId, isChatWith, newCompanionChatId, saleValue, skillEffects, skillsAfterSale } from './collection';
import type { CollectionState } from './collection';
import { deleteCompanion, saveProfile } from './db';
import { resolvePersona } from './personaResolver';
import { changeSettings } from './settings';
import { deleteConversation, loadChats, moveConversation } from './subjectDb';

/** What happens to what she and the player said, when she is sold. */
export type ChatFate = { kind: 'stash' } | { kind: 'delete' } | { kind: 'transfer'; to: string };

export interface Sale {
  characterId: string;
  /** How many copies; all of them sends her away. */
  count: number;
  chats: ChatFate;
}

const collection = (): CollectionState => useBoundStore.getState().settings.collection;
const patch = (next: Partial<CollectionState>) => changeSettings({ collection: { ...collection(), ...next } });

export const ownedCount = (): number => new Set(Object.values(useBoundStore.getState().companions).map((c) => c.characterId)).size;

export const isOverLimit = (): boolean => ownedCount() > COLLECTION_LIMIT;

const instanceOf = (characterId: string) => Object.values(useBoundStore.getState().companions).find((c) => c.characterId === characterId);

/** What a sale pays, with her skills counted. */
export function quote(characterId: string, count: number): number {
  const persona = resolvePersona(characterId, useBoundStore.getState().proceduralCharacters);
  if (!persona) return 0;
  const state = collection();
  return saleValue(persona.rarity, copiesOf(state, characterId), count, skillEffects(state, characterId).sellBonus);
}

/** A copy of someone already owned: a skill point. */
export function addCopy(characterId: string): number {
  const state = collection();
  const copies = copiesOf(state, characterId) + 1;
  patch({ copies: { ...state.copies, [characterId]: copies } });
  return copies;
}

export function buySkill(characterId: string, skillId: string): void {
  const state = collection();
  patch({ skills: { ...state.skills, [characterId]: [...(state.skills[characterId] ?? []), skillId] } });
}

export function setAutoSell(characterId: string, on: boolean): void {
  const rest = collection().autoSell.filter((id) => id !== characterId);
  patch({ autoSell: on ? [...rest, characterId] : rest });
}

/** Her chats move to someone else, as chats of their own, or are thrown away. Stashed ones stay for if she comes back. */
async function settleChats(instanceId: string, fate: ChatFate): Promise<void> {
  if (fate.kind === 'stash') return;
  const store = useBoundStore.getState();
  const ids = Object.keys(store.conversations).filter((id) => isChatWith(id, instanceId));
  for (const id of ids) {
    if (fate.kind === 'delete') await deleteConversation(id);
    else {
      const subject = id.split(':')[0];
      await moveConversation(id, `${subject}:${fate.to}:${crypto.randomUUID()}`);
    }
  }
  store.setConversations(await loadChats());
}

/** Sells, one after another. Returns the shards paid. */
export async function sell(sales: Sale[]): Promise<number> {
  const store = useBoundStore.getState();
  let paid = 0;
  for (const sale of sales) {
    const instance = instanceOf(sale.characterId);
    if (!instance) continue;
    const state = collection();
    const copies = copiesOf(state, sale.characterId);
    const count = Math.min(Math.max(1, sale.count), copies);
    paid += quote(sale.characterId, count);
    if (count < copies) {
      patch({
        copies: { ...state.copies, [sale.characterId]: copies - count },
        skills: { ...state.skills, [sale.characterId]: skillsAfterSale(state, sale.characterId, copies - count) },
      });
      continue;
    }
    const { [sale.characterId]: _copies, ...copiesLeft } = state.copies;
    const { [sale.characterId]: _skills, ...skillsLeft } = state.skills;
    await settleChats(instance.instanceId, sale.chats);
    store.removeCompanion(instance.instanceId);
    await deleteCompanion(instance.instanceId);
    patch({ copies: copiesLeft, skills: skillsLeft });
  }
  store.addShards(paid);
  const { profile } = useBoundStore.getState();
  if (profile) await saveProfile(profile);
  return paid;
}

/**
 * Called when the collection changes: sells those the player chose to sell on
 * arrival. Returns who was sold, for a notice.
 */
export async function sellAuto(): Promise<{ characterId: string; shards: number }[]> {
  const sold: { characterId: string; shards: number }[] = [];
  for (const characterId of collection().autoSell) {
    if (!instanceOf(characterId)) continue;
    const count = copiesOf(collection(), characterId);
    const shards = quote(characterId, count);
    await sell([{ characterId, count, chats: { kind: 'stash' } }]);
    sold.push({ characterId, shards });
  }
  return sold;
}

export function dismissRoomNotice(): void {
  patch({ dismissedAt: ownedCount() });
}

// ---------------------------------------------------------------------------
// Several chats with one companion
// ---------------------------------------------------------------------------

const selectChat = (first: string, current: string) =>
  patch({ chats: { ...collection().chats, current: { ...collection().chats.current, [first]: current } } });

/** A fresh chat with her about this subject. The old one is kept; she is the same person in it. */
export function newCompanionChat(subjectId: string, instanceId: string): void {
  const first = firstChatId(subjectId, instanceId);
  const open = collection().chats.current[first] ?? first;
  if ((useBoundStore.getState().conversations[open] ?? []).length === 0) return;
  selectChat(first, newCompanionChatId(subjectId, instanceId));
}

export function openCompanionChat(subjectId: string, instanceId: string, id: string): void {
  selectChat(firstChatId(subjectId, instanceId), id);
}

export function renameCompanionChat(id: string, name: string): void {
  const names = { ...collection().chats.names };
  if (name.trim()) names[id] = name.trim().slice(0, 80);
  else delete names[id];
  patch({ chats: { ...collection().chats, names } });
}

export async function deleteCompanionChat(subjectId: string, instanceId: string, id: string): Promise<void> {
  const first = firstChatId(subjectId, instanceId);
  useBoundStore.getState().removeConversation(id);
  await deleteConversation(id);
  const names = { ...collection().chats.names };
  delete names[id];
  const current = { ...collection().chats.current };
  if ((current[first] ?? first) === id) delete current[first];
  patch({ chats: { current, names } });
}
