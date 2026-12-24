import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import {
  RANDOM_BANNER_CONFIG,
  pullRoulette,
  wagerReroll,
  countRandomCompanions,
  isRandomRosterFull,
} from '../../../lib/randomBanner';
import type { RandomBannerRarity } from '../../../lib/randomBanner';
import { adoptGeneratedCompanion } from '../../../lib/generatedCompanions';
import { deleteCompanion, saveProfile } from '../../../lib/db';
import { SplashArt } from '../../art/components/SplashArt';
import { SummonAnimation } from '../../summon/SummonAnimation';
import { BarScene } from './BarScene';
import { lookInPool } from '../../../lib/generation/companionPool';
import { pickConsolation, CONSOLATION_GEMS } from '../../../lib/summon/consolation';
import { changeProfile } from '../../../lib/profileActions';
import type { Side } from '../../../lib/barGame';
import type { SummonOutcome } from '../../../lib/summon/slides';
import type { RouletteOutcome } from '../../../lib/randomBanner';
import type { CompanionPersona } from '../../../core/types/companion';

const RARITY_COLOR: Record<number, string> = { 3: '#8ab4f8', 4: '#d19cff', 5: 'var(--gold)' };

export function RandomBannerScreen() {
  const profile = useBoundStore((s) => s.profile);
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const spendShards = useBoundStore((s) => s.spendShards);
  const addShards = useBoundStore((s) => s.addShards);
  const removeCompanion = useBoundStore((s) => s.removeCompanion);

  const [isPulling, setIsPulling] = useState(false);
  const [wagerInProgress, setWagerInProgress] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<
    { hit: false; prize: string } | { hit: true; characterId: string; displayName: string; rarity: number } | null
  >(null);
  const [duel, setDuel] = useState<{ fate: Side; opponent: { characterId: string | null; name: string; persona?: CompanionPersona | null }; stakes: string; done: (winner: Side) => void } | null>(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ outcome: SummonOutcome; ready: Promise<unknown>; pulled?: Promise<string | null>; done: () => void } | null>(null);

  const randomInstances = Object.values(companions).filter((c) => proceduralCharacters[c.characterId]);
  const rosterCount = countRandomCompanions(companions, proceduralCharacters);
  const rosterFull = isRandomRosterFull(companions, proceduralCharacters);

  const addNewRandomCompanion = (rarity: RandomBannerRarity) => adoptGeneratedCompanion(rarity, 'random_banner');

  const handlePull = async () => {
    setError(null);
    if (!profile) return;
    if (rosterFull) {
      setError(`Your random roster is full (${RANDOM_BANNER_CONFIG.rosterCap}/${RANDOM_BANNER_CONFIG.rosterCap}). Discard or wager one below to make room.`);
      return;
    }
    const spent = spendShards(RANDOM_BANNER_CONFIG.shardCostPerPull);
    if (!spent) {
      setError(`Not enough shards - need ${RANDOM_BANNER_CONFIG.shardCostPerPull}, have ${profile.shards}.`);
      return;
    }

    setIsPulling(true);
    // The roulette shows while her design is made, if she is hit.
    const outcome = pullRoulette();
    await roll(outcome, async () => {
      // Refund on failure (e.g. local model unreachable).
      addShards(RANDOM_BANNER_CONFIG.shardCostPerPull);
      const updatedProfile = useBoundStore.getState().profile;
      if (updatedProfile) await saveProfile(updatedProfile);
    });
    setIsPulling(false);
    const updatedProfile = useBoundStore.getState().profile;
    if (updatedProfile) await saveProfile(updatedProfile);
  };

  /** Bartenders for a miss, who look like anyone else until the duel is over. */
  const HOUSE = ['Madame Dregs', 'Vesper', 'Ruby Lees', 'Sable', 'Lady Absinthe'];

  /** What the player gets for losing: a look for their profile, or gems when they have them all. */
  const consolation = (): string => {
    const prize = pickConsolation(useBoundStore.getState().settings.profile);
    if (prize) {
      changeProfile({ owned: [...useBoundStore.getState().settings.profile.owned, prize.id] });
      return `${prize.name} (${prize.kind === 'cardStyle' ? 'card style' : prize.kind}), for your profile`;
    }
    useBoundStore.getState().addGems(CONSOLATION_GEMS);
    return `${CONSOLATION_GEMS} gems`;
  };

  /**
   * The duel for an outcome, then what came out. The one across the bar is who the
   * player gets if they win, and a hit is a win (src/lib/barGame.ts says how that
   * is arranged). `onFail` undoes what the attempt took.
   */
  const roll = async (outcome: RouletteOutcome, onFail: () => Promise<void> | void) => {
    setFinding(true);
    const made = outcome.hit ? addNewRandomCompanion(outcome.rarity) : Promise.resolve(null);
    made.catch(() => {});
    let persona: Awaited<typeof made> = null;
    try {
      // The same wait whatever came out, so that the wait tells nothing.
      [persona] = await Promise.all([made, new Promise((resolve) => window.setTimeout(resolve, 2500))]);
    } catch (err) {
      setFinding(false);
      setError(err instanceof Error ? err.message : String(err));
      await onFail();
      return;
    }
    setFinding(false);
    const seat = persona ?? lookInPool();
    // Whoever sits there is someone you could take home, won or not: her picture, her face, her voice.
    const opponent = { characterId: seat?.characterId ?? null, name: seat?.displayName ?? HOUSE[Math.floor(Math.random() * HOUSE.length)], persona: seat };
    await new Promise<Side>((resolve) => setDuel({ fate: outcome.hit ? 'you' : 'her', opponent, stakes: 'Outdrink her and she comes home with you. Lose, and the bar still pays.', done: resolve }));
    setDuel(null);
    if (outcome.hit && persona) {
      // The big reveal of what was won.
      await new Promise<void>((resolve) => setPlaying({ outcome: { rarity: outcome.rarity }, ready: Promise.resolve(), pulled: Promise.resolve(persona.characterId), done: resolve }));
      setPlaying(null);
      setLastResult({ hit: true, characterId: persona.characterId, displayName: persona.displayName, rarity: outcome.rarity });
    } else {
      setLastResult({ hit: false, prize: consolation() });
      const updatedProfile = useBoundStore.getState().profile;
      if (updatedProfile) await saveProfile(updatedProfile);
    }
  };

  // Only the companion goes. Her persona and images stay in the archive.
  const handleDiscard = async (instanceId: string) => {
    removeCompanion(instanceId);
    await deleteCompanion(instanceId);
  };

  const handleWager = async (instanceId: string) => {
    setError(null);
    setWagerInProgress(instanceId);
    const outcome = wagerReroll();
    // Either way, the wagered character is gone - that's the stake.
    removeCompanion(instanceId);
    await deleteCompanion(instanceId);
    await roll(outcome, () => {});
    setWagerInProgress(null);
  };

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '8px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Random Banner</h2>
        <div style={{ color: '#8ab4f8' }}>{profile?.shards ?? 0} shards</div>
      </div>
      <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 16 }}>
        A drinking duel with the one who would come home with you: three glasses, one bites, and
        whoever passes out first loses. Cards and bent rules change how it goes, not the odds:
        one in six to win her (68% three-star / 25% four-star / 7% five-star), and if you lose
        the bar gives you a look for your profile. Every win is a brand-new character.
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: rosterFull ? 'var(--danger)' : 'var(--muted)' }}>
          Roster: {rosterCount}/{RANDOM_BANNER_CONFIG.rosterCap}
        </span>
        <button
          onClick={handlePull}
          disabled={isPulling || rosterFull}
          style={{
            padding: '10px 20px',
            borderRadius: 8,
            border: 'none',
            background: isPulling || rosterFull ? 'var(--border)' : 'var(--accent-strong)',
            color: '#fff',
            cursor: isPulling || rosterFull ? 'default' : 'pointer',
          }}
        >
          {isPulling ? 'Drinking...' : `Sit down and drink (${RANDOM_BANNER_CONFIG.shardCostPerPull})`}
        </button>
      </div>

      {finding && <div className="bar__finding" role="status">Someone is pulling up a stool...</div>}
      {duel && <BarScene fate={duel.fate} opponent={duel.opponent} stakes={duel.stakes} onDone={duel.done} />}
      {playing && <SummonAnimation kind="reveal" outcome={playing.outcome} ready={playing.ready} pulled={playing.pulled} onDone={playing.done} />}

      {error && <div style={{ color: 'var(--danger)', marginBottom: 16, fontSize: 13 }}>{error}</div>}

      {lastResult && (
        <div
          style={{
            marginBottom: 20,
            padding: 14,
            borderRadius: 10,
            background: 'var(--surface)',
            border: `1px solid ${lastResult.hit ? (RARITY_COLOR[lastResult.rarity] ?? 'var(--border)') : 'var(--border)'}`,
            textAlign: 'center',
          }}
        >
          {lastResult.hit ? (
            <>
              <div style={{ color: RARITY_COLOR[lastResult.rarity], fontSize: 13 }}>
                {'★'.repeat(lastResult.rarity)} - You shot
              </div>
              <div style={{ fontWeight: 'bold', marginTop: 4, marginBottom: 10 }}>{lastResult.displayName}</div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <SplashArt characterId={lastResult.characterId} width={200} />
              </div>
            </>
          ) : (
            <div>
              <div style={{ color: 'var(--muted)' }}>She wins this one. The bar pays you anyway:</div>
              <strong>{lastResult.prize}</strong>
            </div>
          )}
        </div>
      )}

      {randomInstances.length > 0 && (
        <>
          <h3 style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 8 }}>Your random roster</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {randomInstances.map((instance) => {
              const persona = proceduralCharacters[instance.characterId];
              if (!persona) return null;
              return (
                <div
                  key={instance.instanceId}
                  style={{
                    background: 'var(--surface)',
                    border: `1px solid ${RARITY_COLOR[persona.rarity] ?? 'var(--border)'}`,
                    borderRadius: 10,
                    padding: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ color: RARITY_COLOR[persona.rarity], fontSize: 11 }}>
                      {'★'.repeat(persona.rarity)}
                    </div>
                    <strong>{persona.displayName}</strong>
                    <span style={{ marginLeft: 6, color: 'var(--muted)', fontSize: 12 }}>{persona.specialty}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      onClick={() => handleWager(instance.instanceId)}
                      disabled={wagerInProgress !== null}
                      title="Bet her on one more spin - win and she's replaced by someone new, lose and she's gone"
                      style={{
                        padding: '5px 10px',
                        borderRadius: 6,
                        border: '1px solid var(--gold)',
                        background: 'transparent',
                        color: 'var(--gold)',
                        fontSize: 12,
                        cursor: wagerInProgress ? 'default' : 'pointer',
                      }}
                    >
                      {wagerInProgress === instance.instanceId ? 'Spinning...' : 'Wager'}
                    </button>
                    <button
                      onClick={() => handleDiscard(instance.instanceId)}
                      style={{
                        padding: '5px 10px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        background: 'transparent',
                        color: 'var(--muted)',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
