import type { StateCreator } from 'zustand';

export type AppTab = 'home' | 'study' | 'add' | 'browse' | 'stats' | 'headmaster' | 'subjects' | 'chat' | 'commissions' | 'gacha' | 'shop' | 'random' | 'abilities' | 'studio' | 'archive' | 'settings' | 'sandbox';

export interface UiSlice {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  hasUnseenAbilityUnlock: boolean;
  setHasUnseenAbilityUnlock: (value: boolean) => void;
}

export const createUiSlice: StateCreator<UiSlice> = (set) => ({
  activeTab: 'home',
  setActiveTab: (tab) => set({ activeTab: tab }),
  hasUnseenAbilityUnlock: false,
  setHasUnseenAbilityUnlock: (value) => set({ hasUnseenAbilityUnlock: value }),
});
