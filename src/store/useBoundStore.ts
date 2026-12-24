import { create } from 'zustand';
import { createProfileSlice } from './slices/createProfileSlice';
import type { ProfileSlice } from './slices/createProfileSlice';
import { createCompanionSlice } from './slices/createCompanionSlice';
import type { CompanionSlice } from './slices/createCompanionSlice';
import { createStudySlice } from './slices/createStudySlice';
import type { StudySlice } from './slices/createStudySlice';
import { createChatSlice } from './slices/createChatSlice';
import type { ChatSlice } from './slices/createChatSlice';
import { createCommissionsSlice } from './slices/createCommissionsSlice';
import type { CommissionsSlice } from './slices/createCommissionsSlice';
import { createUiSlice } from './slices/createUiSlice';
import type { UiSlice } from './slices/createUiSlice';
import { createProceduralCharacterSlice } from './slices/createProceduralCharacterSlice';
import type { ProceduralCharacterSlice } from './slices/createProceduralCharacterSlice';
import { createCharacterArtSlice } from './slices/createCharacterArtSlice';
import type { CharacterArtSlice } from './slices/createCharacterArtSlice';
import { createStudioSlice } from './slices/createStudioSlice';
import type { StudioSlice } from './slices/createStudioSlice';
import { createLogSlice } from './slices/createLogSlice';
import type { LogSlice } from './slices/createLogSlice';
import { createSettingsSlice } from './slices/createSettingsSlice';
import type { SettingsSlice } from './slices/createSettingsSlice';
import { createPomodoroSlice } from './slices/createPomodoroSlice';
import type { PomodoroSlice } from './slices/createPomodoroSlice';
import { createSubjectSlice } from './slices/createSubjectSlice';
import type { SubjectSlice } from './slices/createSubjectSlice';
import { createEngineSlice } from './slices/createEngineSlice';
import type { EngineSlice } from './slices/createEngineSlice';
import { createNotificationSlice } from './slices/createNotificationSlice';
import type { NotificationSlice } from './slices/createNotificationSlice';
import { createVoiceSlice } from './slices/createVoiceSlice';
import type { VoiceSlice } from './slices/createVoiceSlice';
import { createHearingSlice } from './slices/createHearingSlice';
import type { HearingSlice } from './slices/createHearingSlice';
import { createSetupSlice } from './slices/createSetupSlice';
import type { SetupSlice } from './slices/createSetupSlice';
import { createShopSlice } from './slices/createShopSlice';
import type { ShopSlice } from './slices/createShopSlice';
import { createGenerationSlice } from './slices/createGenerationSlice';
import type { GenerationSlice } from './slices/createGenerationSlice';
import { createLectureSlice } from './slices/createLectureSlice';
import type { LectureSlice } from './slices/createLectureSlice';
import { createLearnerSlice } from './slices/createLearnerSlice';
import type { LearnerSlice } from './slices/createLearnerSlice';

type BoundStoreState = ProfileSlice &
  CompanionSlice &
  StudySlice &
  ChatSlice &
  CommissionsSlice &
  UiSlice &
  ProceduralCharacterSlice &
  CharacterArtSlice &
  StudioSlice &
  LogSlice &
  SettingsSlice &
  PomodoroSlice &
  SubjectSlice &
  EngineSlice &
  NotificationSlice &
  VoiceSlice &
  HearingSlice &
  SetupSlice &
  ShopSlice &
  GenerationSlice &
  LearnerSlice &
  LectureSlice;

export const useBoundStore = create<BoundStoreState>()((...a) => ({
  ...createProfileSlice(...a),
  ...createCompanionSlice(...a),
  ...createStudySlice(...a),
  ...createChatSlice(...a),
  ...createCommissionsSlice(...a),
  ...createUiSlice(...a),
  ...createProceduralCharacterSlice(...a),
  ...createCharacterArtSlice(...a),
  ...createStudioSlice(...a),
  ...createLogSlice(...a),
  ...createSettingsSlice(...a),
  ...createPomodoroSlice(...a),
  ...createSubjectSlice(...a),
  ...createEngineSlice(...a),
  ...createNotificationSlice(...a),
  ...createVoiceSlice(...a),
  ...createHearingSlice(...a),
  ...createSetupSlice(...a),
  ...createShopSlice(...a),
  ...createGenerationSlice(...a),
  ...createLearnerSlice(...a),
  ...createLectureSlice(...a),
}));
