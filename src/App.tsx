import { useEffect, useState } from 'react';
import { DevSandbox } from './features/language-engine/components/DevSandbox';
import { ChatPanel } from './features/chat/components/ChatPanel';
import { ReviewSession } from './features/srs/components/ReviewSession';
import { CommissionsPanel } from './features/commissions/components/CommissionsPanel';
import { GachaScreen } from './features/gacha/components/GachaScreen';
import { AbilitiesPanel } from './features/abilities/components/AbilitiesPanel';
import { RandomBannerScreen } from './features/randomBanner/components/RandomBannerScreen';
import { StudioPanel } from './features/studio/components/StudioPanel';
import { ArchivePanel } from './features/archive/components/ArchivePanel';
import { SettingsPanel } from './features/settings/components/SettingsPanel';
import { ActivityLogToggle } from './features/activityLog/components/ActivityLogToggle';
import { useBoundStore } from './store/useBoundStore';
import type { AppTab } from './store/slices/createUiSlice';
import { COMMISSION_DEFINITIONS, todayKey } from './data/commissions';
import { defaultRelationshipStats } from './lib/relationship';
import { checkForNewUnlocks } from './lib/abilityUnlocks';
import { resolvePersona } from './lib/personaResolver';
import { needsReview } from './core/types/studio';
import { processStudio } from './lib/studioQueue';
import { processLoraTraining, statesAtStart } from './lib/loraTraining';
import { TrainingControls } from './features/settings/components/TrainingControls';
import { queueMissingArt } from './lib/artQueue';
import * as db from './lib/db';

const DEV_USER_ID = 'usr_dev_test_01';
const STARTER_CHARACTER_ID = 'rin_slang';

const TABS: AppTab[] = ['chat', 'review', 'commissions', 'gacha', 'random', 'abilities', 'studio', 'archive', 'settings', 'sandbox'];

function App() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const setProfile = useBoundStore((s) => s.setProfile);
  const setCompanions = useBoundStore((s) => s.setCompanions);
  const setSrsRecords = useBoundStore((s) => s.setSrsRecords);
  const setActiveCompanion = useBoundStore((s) => s.setActiveCompanion);
  const setConversation = useBoundStore((s) => s.setConversation);
  const setCommissions = useBoundStore((s) => s.setCommissions);
  const setVocabDictionary = useBoundStore((s) => s.setVocabDictionary);
  const setProceduralCharacters = useBoundStore((s) => s.setProceduralCharacters);
  const setAllStudioStates = useBoundStore((s) => s.setAllStudioStates);
  const setAllCharacterArt = useBoundStore((s) => s.setAllCharacterArt);
  const setCharacterImages = useBoundStore((s) => s.setCharacterImages);
  const patchSettings = useBoundStore((s) => s.patchSettings);
  const hasDesignToReview = useBoundStore((s) =>
    Object.values(s.companions).some((c) => needsReview(s.studioStates[c.characterId])),
  );
  const unlockAbility = useBoundStore((s) => s.unlockAbility);
  const hasUnseenAbilityUnlock = useBoundStore((s) => s.hasUnseenAbilityUnlock);
  const setHasUnseenAbilityUnlock = useBoundStore((s) => s.setHasUnseenAbilityUnlock);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const profile = useBoundStore((s) => s.profile);
  const activeTab = useBoundStore((s) => s.activeTab);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);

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

        for (const c of companions) {
          const log = await db.loadConversation(c.instanceId);
          setConversation(c.instanceId, log);
        }

        const srsRecords = await db.loadSrsRecords();
        setSrsRecords(srsRecords);

        const vocabDictionary = await db.loadVocabDictionary();
        setVocabDictionary(vocabDictionary);

        const proceduralCharacters = await db.loadProceduralCharacters();
        setProceduralCharacters(proceduralCharacters);

        patchSettings(await db.loadSettings());

        setAllStudioStates(await statesAtStart(await db.loadStudioStates()));

        const characterArt = await db.loadAllCharacterArt();
        setAllCharacterArt(characterArt);
        setCharacterImages(await db.loadCharacterImages());

        // Seed today's commissions if this is the first launch today.
        const today = todayKey();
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

  if (initError) {
    return (
      <div style={{ padding: 40, color: '#ff6b6b' }}>
        Failed to initialize the database: {initError}
      </div>
    );
  }

  if (!ready) {
    return <div style={{ padding: 40, color: '#888' }}>Loading Kotoba no Kizuna...</div>;
  }

  return (
    <div
      style={{
        height: '100%',
        background: '#111',
        color: '#eee',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <nav
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderBottom: '1px solid #333',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => {
                setActiveTab(t);
                if (t === 'abilities') setHasUnseenAbilityUnlock(false);
              }}
              style={{
                position: 'relative',
                padding: '8px 14px',
                borderRadius: 6,
                border: 'none',
                background: activeTab === t ? '#007acc' : '#2a2a2a',
                color: '#fff',
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {t}
              {((t === 'abilities' && hasUnseenAbilityUnlock) || (t === 'studio' && hasDesignToReview)) && (
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: '#ff6b6b',
                  }}
                />
              )}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap' }}>
          <TrainingControls compact />
          <ActivityLogToggle />
          <div style={{ display: 'flex', gap: 12, color: '#ffd166', fontSize: 14 }}>
            <span>{profile?.gems ?? 0} gems</span>
            <span style={{ color: '#8ab4f8' }}>{profile?.shards ?? 0} shards</span>
          </div>
        </div>
      </nav>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <div
          style={{
            display: activeTab === 'chat' ? 'flex' : 'none',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
          }}
        >
          {Object.keys(companions).length > 1 && (
            <div
              style={{
                display: 'flex',
                gap: 6,
                padding: '10px 16px',
                borderBottom: '1px solid #222',
                flexShrink: 0,
              }}
            >
              {Object.values(companions).map((c) => {
                const label = resolvePersona(c.characterId, proceduralCharacters)?.displayName ?? c.characterId;
                return (
                  <button
                    key={c.instanceId}
                    onClick={() => setActiveCompanion(c.instanceId)}
                    style={{
                      padding: '5px 12px',
                      borderRadius: 14,
                      border: 'none',
                      fontSize: 12,
                      background: activeCompanionId === c.instanceId ? '#007acc' : '#2a2a2a',
                      color: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0 }}>
            {activeCompanionId && <ChatPanel instanceId={activeCompanionId} />}
          </div>
        </div>

        <div style={{ display: activeTab === 'review' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <ReviewSession />
        </div>
        <div style={{ display: activeTab === 'commissions' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <CommissionsPanel />
        </div>
        <div style={{ display: activeTab === 'gacha' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <GachaScreen />
        </div>
        <div style={{ display: activeTab === 'random' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <RandomBannerScreen />
        </div>
        <div style={{ display: activeTab === 'abilities' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <AbilitiesPanel />
        </div>
        <div style={{ display: activeTab === 'studio' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <StudioPanel />
        </div>
        <div style={{ display: activeTab === 'archive' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <ArchivePanel />
        </div>
        <div style={{ display: activeTab === 'settings' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <SettingsPanel />
        </div>
        <div style={{ display: activeTab === 'sandbox' ? 'block' : 'none', height: '100%', overflow: 'auto' }}>
          <DevSandbox />
        </div>
      </div>
    </div>
  );
}

export default App;
