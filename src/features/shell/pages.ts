import { ProfilePage } from '../profile/ProfilePage';
import type { ComponentType } from 'react';
import type { AppTab } from '../../store/slices/createUiSlice';
import { DevSandbox } from '../../features/language-engine/components/DevSandbox';
import { ChatPage } from '../../features/chat/ChatPage';
import { HeadmasterPage } from '../../features/headmaster/HeadmasterPage';
import { SubjectsPage } from '../../features/subjects/SubjectsPage';
import { CommissionsPage } from '../../features/commissions/Commissions';
import { GachaScreen } from '../../features/gacha/components/GachaScreen';
import { ShopPage } from '../../features/shop/ShopPage';
import { AbilitiesPanel } from '../../features/abilities/components/AbilitiesPanel';
import { StudioPanel } from '../../features/studio/components/StudioPanel';
import { ArchivePanel } from '../../features/archive/components/ArchivePanel';
import { SettingsPanel } from '../../features/settings/components/SettingsPanel';
import { AddPage } from '../../features/add/AddPage';
import { DecksPage } from '../../features/study/DecksPage';
import { BrowsePage } from '../../features/browse/BrowsePage';
import { CollectionPage } from '../../features/collection/CollectionPage';
import { StatsPage } from '../../features/stats/StatsPage';
import { LecturePage } from '../../features/lecture/LecturePage';
import { HomeworkPage } from '../../features/lecture/HomeworkPage';
import { StoriesPage } from '../../features/story/StoriesPage';
import { WorldPage } from '../../features/world/WorldPage';

/** The page of each tab, except the home page, which shows these as widgets. */
export const PAGES: Partial<Record<AppTab, ComponentType>> = {
  add: AddPage,
  browse: BrowsePage,
  decks: DecksPage,
  stats: StatsPage,
  chat: ChatPage,
  headmaster: HeadmasterPage,
  subjects: SubjectsPage,
  lecture: LecturePage,
  homework: HomeworkPage,
  stories: StoriesPage,
  world: WorldPage,
  commissions: CommissionsPage,
  gacha: GachaScreen,
  shop: ShopPage,
  collection: CollectionPage,
  abilities: AbilitiesPanel,
  studio: StudioPanel,
  archive: ArchivePanel,
  profile: ProfilePage,
  settings: SettingsPanel,
  sandbox: DevSandbox,
};
