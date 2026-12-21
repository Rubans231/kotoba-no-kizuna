import type { StateCreator } from 'zustand';

export type AppTab = 'home' | 'study' | 'add' | 'browse' | 'decks' | 'stats' | 'headmaster' | 'subjects' | 'chat' | 'commissions' | 'gacha' | 'shop' | 'abilities' | 'studio' | 'archive' | 'settings' | 'lecture' | 'homework' | 'sandbox' | 'profile' | 'collection';

export type ShopTab = 'daily' | 'monthly' | 'featured' | 'collection';
export type ProfileSection = 'info' | 'companions' | 'collection' | 'activity';

export interface UiSlice {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  hasUnseenAbilityUnlock: boolean;
  /** The command palette, over any page. */
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  /** The home page is being rearranged. */
  homeEditing: boolean;
  setHomeEditing: (editing: boolean) => void;
  shopTab: ShopTab;
  setShopTab: (tab: ShopTab) => void;
  profileSection: ProfileSection;
  setProfileSection: (section: ProfileSection) => void;
  settingsSection: string;
  setSettingsSection: (section: string) => void;
  setHasUnseenAbilityUnlock: (value: boolean) => void;
}

export const createUiSlice: StateCreator<UiSlice> = (set) => ({
  activeTab: 'home',
  setActiveTab: (tab) => set({ activeTab: tab }),
  hasUnseenAbilityUnlock: false,
  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  homeEditing: false,
  setHomeEditing: (editing) => set({ homeEditing: editing }),
  shopTab: 'daily',
  setShopTab: (shopTab) => set({ shopTab }),
  profileSection: 'info',
  setProfileSection: (profileSection) => set({ profileSection }),
  settingsSection: 'Study',
  setSettingsSection: (section) => set({ settingsSection: section }),
  setHasUnseenAbilityUnlock: (value) => set({ hasUnseenAbilityUnlock: value }),
});
