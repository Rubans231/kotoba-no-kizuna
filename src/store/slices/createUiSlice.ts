import type { StateCreator } from 'zustand';

export type AppTab = 'home' | 'study' | 'add' | 'browse' | 'decks' | 'stats' | 'headmaster' | 'subjects' | 'chat' | 'commissions' | 'gacha' | 'shop' | 'abilities' | 'studio' | 'archive' | 'settings' | 'lecture' | 'homework' | 'sandbox' | 'profile' | 'collection' | 'stories' | 'world';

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
  /** The guided tour, over any page, and the step it is at. */
  tourOpen: boolean;
  setTourOpen: (open: boolean) => void;
  tourStep: number;
  setTourStep: (step: number) => void;
  shopTab: ShopTab;
  setShopTab: (tab: ShopTab) => void;
  profileSection: ProfileSection;
  setProfileSection: (section: ProfileSection) => void;
  settingsSection: string;
  setSettingsSection: (section: string) => void;
  /** The story or moment playing full screen, by its key (src/lib/story/); null: none. */
  playingStory: string | null;
  setPlayingStory: (key: string | null) => void;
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
  tourOpen: false,
  setTourOpen: (tourOpen) => set({ tourOpen }),
  tourStep: 0,
  setTourStep: (tourStep) => set({ tourStep }),
  shopTab: 'daily',
  setShopTab: (shopTab) => set({ shopTab }),
  profileSection: 'info',
  setProfileSection: (profileSection) => set({ profileSection }),
  settingsSection: 'Study',
  setSettingsSection: (section) => set({ settingsSection: section }),
  playingStory: null,
  setPlayingStory: (key) => set({ playingStory: key }),
  setHasUnseenAbilityUnlock: (value) => set({ hasUnseenAbilityUnlock: value }),
});
