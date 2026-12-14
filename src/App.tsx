import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { DevSandbox } from './features/language-engine/components/DevSandbox';
import { ChatPage } from './features/chat/ChatPage';
import { HeadmasterPage } from './features/headmaster/HeadmasterPage';
import { SubjectsPage } from './features/subjects/SubjectsPage';
import { SubjectSuggestion } from './features/subjects/SubjectSuggestion';
import { CommissionsPanel } from './features/commissions/components/CommissionsPanel';
import { GachaScreen } from './features/gacha/components/GachaScreen';
import { AbilitiesPanel } from './features/abilities/components/AbilitiesPanel';
import { RandomBannerScreen } from './features/randomBanner/components/RandomBannerScreen';
import { StudioPanel } from './features/studio/components/StudioPanel';
import { ArchivePanel } from './features/archive/components/ArchivePanel';
import { SettingsPanel } from './features/settings/components/SettingsPanel';
import { useBoundStore } from './store/useBoundStore';
import type { AppTab } from './store/slices/createUiSlice';
import { HomePage } from './features/home/HomePage';
import { StudySession } from './features/study/StudySession';
import { AddPage } from './features/add/AddPage';
import { BrowsePage } from './features/browse/BrowsePage';
import { StatsPage } from './features/stats/StatsPage';
import { Sidebar } from './features/shell/Sidebar';
import { today as studyToday } from './lib/studyActions';
import { applyNetworkSettings, ensureSubject, followSchedule } from './lib/subjectActions';
import * as subjectDb from './lib/subjectDb';
import { followEngines, warmUp } from './lib/engines';
import { tickPomodoro } from './lib/pomodoro';
import * as studyDb from './lib/studyDb';
import { COMMISSION_DEFINITIONS } from './data/commissions';
import { defaultRelationshipStats } from './lib/relationship';
import { checkForNewUnlocks } from './lib/abilityUnlocks';
import { processStudio } from './lib/studioQueue';
import { processLoraTraining, statesAtStart } from './lib/loraTraining';
import { queueMissingArt } from './lib/artQueue';
import * as db from './lib/db';

const DEV_USER_ID = 'usr_dev_test_01';
const STARTER_CHARACTER_ID = 'rin_slang';

/** Pages where the sidebar shrinks to icons. */
const WIDE_PAGES: AppTab[] = ['study', 'chat', 'headmaster', 'gacha', 'random', 'studio', 'archive'];

/** Pages with drafts or results to come back to: once opened, they stay mounted. */
const KEPT_PAGES: AppTab[] = ['chat', 'headmaster', 'add', 'gacha', 'random', 'studio'];

/** Pages that scroll inside themselves. */
const FULL_HEIGHT_PAGES: AppTab[] = ['chat', 'headmaster'];

const PAGES: Partial<Record<AppTab, ComponentType>> = {
  home: HomePage,
  add: AddPage,
  browse: BrowsePage,
  stats: StatsPage,
  chat: ChatPage,
  headmaster: HeadmasterPage,
  subjects: SubjectsPage,
  commissions: CommissionsPanel,
  gacha: GachaScreen,
  random: RandomBannerScreen,
  abilities: AbilitiesPanel,
  studio: StudioPanel,
  archive: ArchivePanel,
  settings: SettingsPanel,
  sandbox: DevSandbox,
};

function App() {
  const [ready, setReady] = useState(false);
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
  const setCommissions = useBoundStore((s) => s.setCommissions);
  const setProceduralCharacters = useBoundStore((s) => s.setProceduralCharacters);
  const setAllStudioStates = useBoundStore((s) => s.setAllStudioStates);
  const setAllCharacterArt = useBoundStore((s) => s.setAllCharacterArt);
  const setCharacterImages = useBoundStore((s) => s.setCharacterImages);
  const patchSettings = useBoundStore((s) => s.patchSettings);
  const unlockAbility = useBoundStore((s) => s.unlockAbility);
  const setHasUnseenAbilityUnlock = useBoundStore((s) => s.setHasUnseenAbilityUnlock);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const companions = useBoundStore((s) => s.companions);
  const session = useBoundStore((s) => s.session);
  const activeTab = useBoundStore((s) => s.activeTab);

  useEffect(() => {
    (async () => {
      try {
        let profile = await db.loadProfile(DEV_USER_ID);
        if (!profile) {
          profile = {
            id: DEV_USER_ID,
            username: 'Robin_Learner',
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
        setAnnotations(await subjectDb.loadAnnotations());

        // First, because the settings say when a day starts.
        const settings = await db.loadSettings();
        patchSettings(settings);
        await applyNetworkSettings(settings.network);
        await followEngines(settings.engines);

        const [decks, cards, reviews] = await Promise.all([studyDb.loadDecks(), studyDb.loadCards(), studyDb.loadReviews()]);
        setStudyData({ decks, cards, reviews });
        const [subjects, materials] = await Promise.all([subjectDb.loadSubjects(), subjectDb.loadMaterials()]);
        setSubjectData({ subjects, materials });
        ensureSubject();
        followSchedule();
        setPomodoro({ pomodoroToday: await studyDb.countFocusBlocks(studyToday()) });

        const proceduralCharacters = await db.loadProceduralCharacters();
        setProceduralCharacters(proceduralCharacters);

        setAllStudioStates(await statesAtStart(await db.loadStudioStates()));

        const characterArt = await db.loadAllCharacterArt();
        setAllCharacterArt(characterArt);
        setCharacterImages(await db.loadCharacterImages());

        // Seed today's commissions if this is the first launch today.
        const today = studyToday();
        let commissions = await db.loadCommissions(today);
        if (commissions.length === 0) {
          commissions = COMMISSION_DEFINITIONS.map((def) => ({
            commissionId: def.commissionId,
            date: today,
            target: def.target,
            progress: 0,
            completed: false,
            claimed: false,
            rewardGems: def.rewardGems,
          }));
          for (const c of commissions) await db.upsertCommission(c);
        }
        setCommissions(commissions);

        // Catch any abilities that already qualify from existing save data
        // (e.g. a bond level reached before this feature existed).
        const companionsMap = companions.reduce(
          (acc, c) => ({ ...acc, [c.instanceId]: c }),
          {} as Record<string, (typeof companions)[number]>,
        );
        const newlyUnlocked = checkForNewUnlocks(companionsMap, profile.unlockedAbilities);
        if (newlyUnlocked.length > 0) {
          for (const abilityId of newlyUnlocked) unlockAbility(abilityId);
          setHasUnseenAbilityUnlock(true);
          const profileAfterUnlock = useBoundStore.getState().profile;
          if (profileAfterUnlock) await db.saveProfile(profileAfterUnlock);
        }

        setReady(true);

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
    if (ready && (activeTab === 'chat' || activeTab === 'headmaster')) warmUp('llm');
  }, [ready, activeTab]);

  useEffect(() => {
    const timer = window.setInterval(tickPomodoro, 500);
    return () => window.clearInterval(timer);
  }, []);

  // Also when leaving a page where switching would have been in the way.
  useEffect(() => {
    if (!ready) return;
    followSchedule();
    const timer = window.setInterval(followSchedule, 20_000);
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

  const mounted = (Object.keys(PAGES) as AppTab[]).filter((tab) => tab === activeTab || kept.includes(tab));
  return (
    <div className="shell">
      <Sidebar narrow={WIDE_PAGES.includes(activeTab)} />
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
    </div>
  );
}

export default App;
