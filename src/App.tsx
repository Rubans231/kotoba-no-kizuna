import { convertOldProgress } from './lib/talentActions';
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { SubjectSuggestion } from './features/subjects/SubjectSuggestion';
import { Notifications } from './features/notifications/Notifications';
import { CheerPopIn } from './features/favourite/Favourite';
import { useBoundStore } from './store/useBoundStore';
import type { AppTab } from './store/slices/createUiSlice';
import { HomePage } from './features/home/HomePage';
import { PAGES as OTHER_PAGES } from './features/shell/pages';
import { StudySession } from './features/study/StudySession';
import { Sidebar } from './features/shell/Sidebar';
import { CommandPalette } from './features/shell/CommandPalette';
import { useAppearance, useKeybinds } from './lib/keybinds/useKeybinds';
import { useNavHistory } from './lib/navHistory';
import { today } from './lib/today';
import { applyNetworkSettings, ensureSubject, followSchedule } from './lib/subjectActions';
import * as subjectDb from './lib/subjectDb';
import * as lectureDb from './lib/lecture/db';
import { refreshCommissions } from './lib/commissions';
import { followEngines, warmUp } from './lib/engines';
import { watchGraphicsMemory } from './lib/vram';
import { readsReplies } from './lib/voice/voices';
import { followHearing } from './lib/voice/hearing';
import { followVoiceLevel, stopSpeaking } from './lib/voice/player';
import { followSetup } from './lib/models';
import { withTestingCurrency } from './lib/testing';
import { MissingArtDialog } from './features/shell/MissingArtDialog';
import { StoryPlayer } from './features/story/StoryPlayer';
import { startGeneration } from './lib/generation';
import { WINDOW_DAYS } from './lib/learner/findings';
import { SetupWizard } from './features/setup/SetupWizard';
import { Tour } from './features/tour/Tour';
import { RoomGuard } from './features/collection/RoomGuard';
import { GenerationBar, StudioBar } from './features/generation/GenerationBar';
import { tickPomodoro } from './lib/pomodoro';
import * as studyDb from './lib/studyDb';
import { defaultRelationshipStats } from './lib/relationship';
import { processStudio } from './lib/studioQueue';
import { processLoraTraining, statesAtStart } from './lib/loraTraining';
import { queueMissingArt } from './lib/artQueue';
import * as db from './lib/db';

const DEV_USER_ID = 'usr_dev_test_01';
const STARTER_CHARACTER_ID = 'rin_slang';

/** Pages where the sidebar shrinks to icons. */
const WIDE_PAGES: AppTab[] = ['study', 'chat', 'headmaster', 'gacha', 'studio', 'archive', 'world'];

/** Pages with drafts or results to come back to: once opened, they stay mounted. */
const KEPT_PAGES: AppTab[] = ['chat', 'headmaster', 'add', 'gacha', 'studio'];

/** Pages that scroll inside themselves. */
const FULL_HEIGHT_PAGES: AppTab[] = ['chat', 'headmaster', 'world'];

function App() {
  const [ready, setReady] = useState(false);
  const playingStory = useBoundStore((s) => s.playingStory);
  const [kept, setKept] = useState<AppTab[]>([]);
  const [initError, setInitError] = useState<string | null>(null);

  const setProfile = useBoundStore((s) => s.setProfile);
  const setCompanions = useBoundStore((s) => s.setCompanions);
  const setStudyData = useBoundStore((s) => s.setStudyData);
  const setPomodoro = useBoundStore((s) => s.setPomodoro);
  const setActiveCompanion = useBoundStore((s) => s.setActiveCompanion);
  const setConversations = useBoundStore((s) => s.setConversations);
  const setAnnotations = useBoundStore((s) => s.setAnnotations);
  const setSubjectData = useBoundStore((s) => s.setSubjectData);
  const setProceduralCharacters = useBoundStore((s) => s.setProceduralCharacters);
  const setAllStudioStates = useBoundStore((s) => s.setAllStudioStates);
  const setAllCharacterArt = useBoundStore((s) => s.setAllCharacterArt);
  const setCharacterImages = useBoundStore((s) => s.setCharacterImages);
  const patchSettings = useBoundStore((s) => s.patchSettings);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const companions = useBoundStore((s) => s.companions);
  const session = useBoundStore((s) => s.session);
  const activeTab = useBoundStore((s) => s.activeTab);
  const setupDone = useBoundStore((s) => s.settings.setupDone);
  const ui = useBoundStore((s) => s.settings.ui);
  const paletteOpen = useBoundStore((s) => s.paletteOpen);
  useKeybinds();
  useNavHistory();
  useAppearance();

  const uiLang = useBoundStore((s) => s.settings.language.ui);
  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  // Leaving the page where something is being read, or switching to another chat, stops it.
  useEffect(() => useBoundStore.subscribe((state, prev) => {
    const chatChanged =
      state.activeCompanionId !== prev.activeCompanionId ||
      state.activeSubjectId !== prev.activeSubjectId ||
      state.settings.headmaster.current !== prev.settings.headmaster.current;
    if (state.activeTab !== prev.activeTab || chatChanged) stopSpeaking();
  }), []);

  useEffect(() => {
    (async () => {
      try {
        let profile = await db.loadProfile(DEV_USER_ID);
        if (!profile) {
          profile = {
            id: DEV_USER_ID,
            username: 'Learner',
            accountLevel: 1,
            experiencePoints: 0,
            unlockedAbilities: [],
            enabledAbilities: [],
            gems: 300,
            shards: 60,
            pityCounter: 0,
            createdAt: new Date().toISOString(),
          };
          await db.saveProfile(profile);
        }
        profile = withTestingCurrency(profile);
        setProfile(profile);

        // Only one companion is free at the start - the rest are earned
        // through the gacha, matching the "meet a new companion" loop.
        let companions = await db.loadCompanions();
        if (companions.length === 0) {
          const starter = {
            instanceId: `inst_${STARTER_CHARACTER_ID}`,
            characterId: STARTER_CHARACTER_ID,
            affectionLevel: 1,
            affectionXp: 0,
            relationshipStats: defaultRelationshipStats(),
            currentOutfitId: 'default',
            isFavorite: false,
            unlockedVoiceLines: [],
            updatedAt: new Date().toISOString(),
          };
          await db.upsertCompanion(starter);
          companions = [starter];
        }
        setCompanions(companions);
        setActiveCompanion(companions[0]?.instanceId ?? null);

        setConversations(await subjectDb.loadChats());
        useBoundStore.getState().setObservations(await db.loadObservations(new Date(Date.now() - WINDOW_DAYS * 86_400_000)));
        setAnnotations(await subjectDb.loadAnnotations());

        // First, because the settings say when a day starts.
        const settings = await db.loadSettings();
        patchSettings(settings);
        // Skills and abilities of the old rules become resonance for talents, once.
        convertOldProgress();
        await applyNetworkSettings(settings.network);
        await followEngines(settings.engines);
        watchGraphicsMemory();
        await followHearing();
        await followVoiceLevel();
        await followSetup();

        const [decks, cards, reviews] = await Promise.all([studyDb.loadDecks(), studyDb.loadCards(), studyDb.loadReviews()]);
        setStudyData({ decks, cards, reviews });
        const [subjects, materials] = await Promise.all([subjectDb.loadSubjects(), subjectDb.loadMaterials()]);
        setSubjectData({ subjects, materials });
        const [lectures, turns, assignments] = await Promise.all([lectureDb.loadLectures(), lectureDb.loadTurns(), lectureDb.loadAssignments()]);
        useBoundStore.getState().setLectureData({ lectures, turns, assignments });
        ensureSubject();
        followSchedule();
        setPomodoro({ pomodoroToday: await studyDb.countFocusBlocks(today()) });

        const proceduralCharacters = await db.loadProceduralCharacters();
        setProceduralCharacters(proceduralCharacters);

        setAllStudioStates(await statesAtStart(await db.loadStudioStates()));

        const characterArt = await db.loadAllCharacterArt();
        setAllCharacterArt(characterArt);
        setCharacterImages(await db.loadCharacterImages());

        await refreshCommissions();

        // Catch any abilities that already qualify from existing save data
        // (e.g. a bond level reached before this feature existed).

        setReady(true);
        void startGeneration();

        // Fire-and-forget: draw designs and training images, and train LoRAs
        // if that's turned on. Never blocks the UI - if ComfyUI or the
        // training script isn't set up, characters just fail and get skipped.
        void processStudio();
        void processLoraTraining();

        // Likewise for art: paint any missing chat scenes / sprites / splash
        // arts for the companions you already own. No-op if everything exists
        // (or if ComfyUI isn't running - the queue just logs and gives up).
        queueMissingArt(companions.map((c) => c.characterId));
      } catch (err) {
        setInitError(err instanceof Error ? err.message : String(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Defensive: if the active companion ever points at something that isn't
  // in the companions map (e.g. stale id, or the map re-seeded around it),
  // fall back to the first available companion instead of rendering a dead
  // end. Combined with the flex layout fix below, this is a belt-and-braces
  // guard, not the primary fix for the "blank screen after gacha" bug -
  // that turned out to be a CSS issue (see index.css).
  useEffect(() => {
    if (!ready) return;
    const ids = Object.keys(companions);
    if (ids.length === 0) return;
    if (!activeCompanionId || !companions[activeCompanionId]) {
      setActiveCompanion(ids[0]);
    }
  }, [ready, companions, activeCompanionId, setActiveCompanion]);

  useEffect(() => {
    if (KEPT_PAGES.includes(activeTab)) setKept((tabs) => (tabs.includes(activeTab) ? tabs : [...tabs, activeTab]));
  }, [activeTab]);

  // The model takes some seconds to start, so begin when a message is likely.
  useEffect(() => {
    if (!ready || (activeTab !== 'chat' && activeTab !== 'headmaster')) return;
    warmUp('llm');
    if (readsReplies()) warmUp('voice');
  }, [ready, activeTab]);

  useEffect(() => {
    const timer = window.setInterval(tickPomodoro, 500);
    return () => window.clearInterval(timer);
  }, []);

  // Also when leaving a page where switching would have been in the way.
  useEffect(() => {
    if (!ready) return;
    const followClock = () => {
      followSchedule();
      void refreshCommissions();
    };
    followClock();
    const timer = window.setInterval(followClock, 20_000);
    return () => window.clearInterval(timer);
  }, [ready, activeTab]);

  if (initError) {
    return (
      <div style={{ padding: 40, color: 'var(--danger)' }}>
        Failed to initialize the database: {initError}
      </div>
    );
  }

  if (!ready) {
    return <div style={{ padding: 40, color: 'var(--muted)' }}>Loading Kotoba no Kizuna...</div>;
  }

  const PAGES: Partial<Record<AppTab, ComponentType>> = { home: HomePage, ...OTHER_PAGES };
  const mounted = (Object.keys(PAGES) as AppTab[]).filter((tab) => tab === activeTab || kept.includes(tab));
  return (
    <div className={`shell ${playingStory ? 'shell--story' : ''}`}>
      {!ui.sidebarHidden && <Sidebar narrow={ui.sidebar === 'auto' ? WIDE_PAGES.includes(activeTab) : ui.sidebar === 'compact'} />}
      <div className="shell__main">
        {(activeTab === 'add' || activeTab === 'headmaster') && <SubjectSuggestion />}
        {activeTab === 'study' && session && <StudySession request={session} />}
        {mounted.map((tab) => {
          const Page = PAGES[tab] as ComponentType;
          return (
            <div key={tab} className={`shell__page ${FULL_HEIGHT_PAGES.includes(tab) ? 'shell__page--full' : ''}`} hidden={tab !== activeTab}>
              <Page />
            </div>
          );
        })}
      </div>
      {paletteOpen && <CommandPalette />}
      <Notifications />
      <CheerPopIn />
      <GenerationBar />
      <StudioBar />
      <RoomGuard />
      {ready && <MissingArtDialog />}
      {playingStory && <StoryPlayer key={playingStory} />}
      {!setupDone && <SetupWizard />}
      <Tour />
    </div>
  );
}

export default App;
