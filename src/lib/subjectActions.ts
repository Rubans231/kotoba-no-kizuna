import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import type { NetworkSettings } from '../core/types/settings';
import type { Material, Subject } from '../core/types/subject';
import { currentSubject } from './schedule';
import { changeSettings } from './settings';
import { JAPANESE_DECK_ID, createDeck, deleteDeck } from './studyActions';
import * as subjectDb from './subjectDb';
import * as lectureDb from './lecture/db';

/** The one chats from before subjects existed belong to (migration 016). */
export const JAPANESE_SUBJECT_ID = 'subject_japanese';

export function saveSubject(subject: Subject): void {
  useBoundStore.getState().putSubject(subject);
  void subjectDb.upsertSubject(subject);
  // Its times may have changed.
  followSchedule();
}

export function createSubject(plan: Pick<Subject, 'name'> & Partial<Subject>): Subject {
  const id = plan.id ?? `subject_${crypto.randomUUID()}`;
  const subject: Subject = {
    description: '',
    level: '',
    topics: [],
    language: '',
    schedule: [],
    createdAt: new Date().toISOString(),
    ...plan,
    id,
    deckId: plan.deckId ?? createDeck(plan.name, null).id,
  };
  saveSubject(subject);
  return subject;
}

/** There is always something to learn. */
export function ensureSubject(): void {
  const { subjects, decks } = useBoundStore.getState();
  if (subjects.length > 0) return;
  if (!decks[JAPANESE_DECK_ID]) createDeck('Japanese', null, JAPANESE_DECK_ID);
  createSubject({ id: JAPANESE_SUBJECT_ID, name: 'Japanese', language: 'ja', level: 'N5, beginner', deckId: JAPANESE_DECK_ID });
}

export function removeSubject(subject: Subject, options: { withDeck: boolean }): void {
  const store = useBoundStore.getState();
  if (store.subjects.length <= 1) return;
  store.removeSubject(subject.id);
  store.removeConversations(`${subject.id}:`);
  store.removeLecturesOf(subject.id);
  void subjectDb.deleteSubject(subject.id);
  void lectureDb.deleteLecturesOf(subject.id);
  if (options.withDeck) deleteDeck(subject.deckId);
  if (store.openSubjectId === subject.id) store.setOpenSubjectId(null);
  if (store.activeSubjectId === subject.id) followSchedule();
}

// ---------------------------------------------------------------------------
// Which subject is active
// ---------------------------------------------------------------------------

/** The player picks a subject. It stays until the schedule says otherwise. */
export function chooseSubject(subjectId: string): void {
  const { setActiveSubjectId, setSuggestedSubjectId } = useBoundStore.getState();
  const subjectChoice = { subjectId, at: new Date().toISOString() };
  setActiveSubjectId(subjectId);
  setSuggestedSubjectId(null);
  changeSettings({ subjectChoice });
}

/** Pages where a sudden switch would take something away. */
const BUSY_TABS = ['chat', 'study', 'add', 'headmaster'];

/** Switches to the subject whose time it is. Call now and then. */
export function followSchedule(): void {
  const store = useBoundStore.getState();
  const due = currentSubject(store.subjects, store.settings.subjectChoice, new Date());
  if (due === store.activeSubjectId) {
    if (store.suggestedSubjectId) store.setSuggestedSubjectId(null);
    return;
  }
  const exists = store.subjects.some((s) => s.id === store.activeSubjectId);
  if (exists && BUSY_TABS.includes(store.activeTab)) {
    if (store.suggestedSubjectId !== due) store.setSuggestedSubjectId(due);
    return;
  }
  store.setActiveSubjectId(due);
  store.setSuggestedSubjectId(null);
}

/** Stays with the current subject although another one is due. */
export function dismissSuggestion(): void {
  const { activeSubjectId } = useBoundStore.getState();
  if (activeSubjectId) chooseSubject(activeSubjectId);
}

export function activeSubject(): Subject | undefined {
  const { subjects, activeSubjectId } = useBoundStore.getState();
  return subjects.find((s) => s.id === activeSubjectId) ?? subjects[0];
}

export function openSubject(subjectId: string | null): void {
  const store = useBoundStore.getState();
  store.setOpenSubjectId(subjectId);
  store.setActiveTab('subjects');
}

// ---------------------------------------------------------------------------
// Material
// ---------------------------------------------------------------------------

export function addMaterial(subjectId: string, content: Pick<Material, 'title' | 'url' | 'text'>): void {
  const material: Material = { ...content, id: crypto.randomUUID(), subjectId, createdAt: new Date().toISOString() };
  useBoundStore.getState().addMaterial(material);
  void subjectDb.insertMaterial(material);
}

export function removeMaterial(id: string): void {
  useBoundStore.getState().removeMaterial(id);
  void subjectDb.deleteMaterial(id);
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

/** Tells the backend what is allowed. It refuses everything before this is called. */
export async function applyNetworkSettings(network: NetworkSettings): Promise<void> {
  await invoke('set_network_policy', {
    policy: {
      web: network.enabled && network.web,
      youtube: network.enabled && network.youtube,
      searchProvider: network.searchProvider,
      exaApiKey: network.exaApiKey,
      searxngUrl: network.searxngUrl,
      mcp: network.enabled && network.mcpEnabled,
    },
  });
}

export function changeNetworkSettings(patch: Partial<NetworkSettings>): void {
  const network = { ...useBoundStore.getState().settings.network, ...patch };
  changeSettings({ network });
  void applyNetworkSettings(network);
}
