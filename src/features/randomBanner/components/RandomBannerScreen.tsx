import { aboutThem } from '../../../lib/gender';
import { useEffect, useState } from 'react';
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
import { lookInPool, peekPool } from '../../../lib/generation/companionPool';
import { aboutHowLong, barReadiness, onSitDown, prepareBar, seatAtBar, takeSitDown } from '../../../lib/barStage';
import { BarStaging } from './BarStaging';
import { Modal } from '../../shell/Modal';
import { notify } from '../../../lib/notify';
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
  const [duel, setDuel] = useState<{ fate: Side; opponent: { characterId: string | null; name: string; persona?: CompanionPersona | null }; stakes: string; done: (winner: Side | 'left') => void } | null>(null);
  const [notReady, setNotReady] = useState<{ pull: boolean; wager?: string } | null>(null);
  const [staging, setStaging] = useState<{ persona: CompanionPersona | null; done: (how: 'ready' | 'left') => void } | null>(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ outcome: SummonOutcome; ready: Promise<unknown>; pulled?: Promise<string | null>; done: () => void } | null>(null);

  const randomInstances = Object.values(companions).filter((c) => proceduralCharacters[c.characterId]);
  const rosterCount = countRandomCompanions(companions, proceduralCharacters);
  const rosterFull = isRandomRosterFull(companions, proceduralCharacters);

  const addNewRandomCompanion = (rarity: RandomBannerRarity) => adoptGeneratedCompanion(rarity, 'random_banner');

  const handlePull = async (decide = false) => {
    setError(null);
    if (!profile) return;
    // Nobody is let in to wait: the bar is ready first, or the roll decides.
    if (!decide && !barReadiness().ready) {
      setNotReady({ pull: true });
      return;
    }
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
    await roll(outcome, decide, async () => {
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
  /**
   * The duel for an outcome, then what came out; or, if `decide`, what came
   * out straight away. The one across the bar is who the player gets if they
   * win, and a hit is a win (src/lib/barGame.ts says how that is arranged).
   * `onFail` undoes what the attempt took.
   */
  const roll = async (outcome: RouletteOutcome, decide: boolean, onFail: () => Promise<void> | void) => {
    // Who sits across the bar: on a hit, the one waiting of that rarity, who is the prize; on a miss, anyone waiting, or the house.
    let persona: CompanionPersona | null = outcome.hit ? peekPool(outcome.rarity) : lookInPool();
    let joined = false;
    if (outcome.hit && !persona) {
      // Nobody of that rarity is waiting: she is written now, and there is no duel with her.
      setFinding(true);
      try {
        persona = await addNewRandomCompanion(outcome.rarity);
        joined = true;
        decide = true;
      } catch (err) {
        setFinding(false);
        setError(err instanceof Error ? err.message : String(err));
        await onFail();
        return;
      }
      setFinding(false);
    }
    let walkedOut = decide;
    if (!decide) {
      seatAtBar(persona);
      // Everything of hers is made (the bar was ready); her pictures are loaded before the first glass.
      const how: 'ready' | 'left' = await new Promise((resolve) => setStaging({ persona, done: resolve }));
      setStaging(null);
      if (how === 'ready') {
        const opponent = { characterId: persona?.characterId ?? null, name: persona?.displayName ?? HOUSE[Math.floor(Math.random() * HOUSE.length)], persona };
        const end = await new Promise<Side | 'left'>((resolve) => setDuel({ fate: outcome.hit ? 'you' : 'her', opponent, stakes: aboutThem('Outdrink her and she comes home with you. Lose, and the bar still pays.', persona), done: resolve }));
        setDuel(null);
        walkedOut = end === 'left';
      } else walkedOut = true;
      seatAtBar(null);
    }
    // Played to the end or decided by the roll, the prize is the banner's roll.
    if (outcome.hit) {
      let winner: CompanionPersona | null = persona;
      if (!joined) {
        try {
          winner = await adoptGeneratedCompanion(outcome.rarity, 'random_banner', undefined, persona?.characterId);
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          await onFail();
          return;
        }
      }
      if (!winner) return;
      // The big reveal of what was won, duel or not.
      await new Promise<void>((resolve) => setPlaying({ outcome: { rarity: outcome.rarity }, ready: Promise.resolve(), pulled: Promise.resolve(winner.characterId), done: resolve }));
      setPlaying(null);
      setLastResult({ hit: true, characterId: winner.characterId, displayName: winner.displayName, rarity: outcome.rarity });
    } else {
      const prize = consolation();
      setLastResult({ hit: false, prize });
      if (walkedOut) notify({ kind: 'done', title: 'The roll decided', text: `Not this time. The bar gives you ${prize}.` });
      const updatedProfile = useBoundStore.getState().profile;
      if (updatedProfile) await saveProfile(updatedProfile);
    }
  };

  // "Sit down" on the notification that the bar is ready brings the player here.
  useEffect(() => onSitDown(() => takeSitDown()), []);

  // Only the companion goes. Her persona and images stay in the archive.
  const handleDiscard = async (instanceId: string) => {
    removeCompanion(instanceId);
    await deleteCompanion(instanceId);
  };

  const handleWager = async (instanceId: string, decide = false) => {
    setError(null);
    if (!decide && !barReadiness().ready) {
      setNotReady({ pull: false, wager: instanceId });
      return;
    }
    setWagerInProgress(instanceId);
    const outcome = wagerReroll();
    // Either way, the wagered character is gone - that's the stake.
    removeCompanion(instanceId);
    await deleteCompanion(instanceId);
    await roll(outcome, decide, () => {});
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
        one in six to win them (68% three-star / 25% four-star / 7% five-star), and if you lose
        the bar gives you a look for your profile. Every win is a brand-new character.
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <span style={{ fontSize: 13, color: rosterFull ? 'var(--danger)' : 'var(--muted)' }}>
          Roster: {rosterCount}/{RANDOM_BANNER_CONFIG.rosterCap}
        </span>
        <button
          onClick={() => void handlePull()}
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
      {notReady && <BarNotReady onClose={() => setNotReady(null)} onPrepare={() => { prepareBar(); setNotReady(null); }} onDecide={() => { const which = notReady; setNotReady(null); void (which.wager ? handleWager(which.wager, true) : handlePull(true)); }} />}
      {staging && <BarStaging persona={staging.persona} onReady={() => staging.done('ready')} onLeave={() => staging.done('left')} />}
      {duel && <BarScene fate={duel.fate} opponent={duel.opponent} stakes={duel.stakes} onDone={duel.done} onLeave={() => duel.done('left')} />}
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
              <div style={{ color: 'var(--muted)' }}>The house wins this one. The bar pays you anyway:</div>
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
                      title={aboutThem("Bet her on one more spin - win and she's replaced by someone new, lose and she's gone", persona)}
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

/** The bar isn't ready: what is left, and the player's choice. Nothing is paid yet. */
function BarNotReady({ onClose, onPrepare, onDecide }: { onClose: () => void; onPrepare: () => void; onDecide: () => void }) {
  // What readiness depends on.
  useBoundStore((s) => s.generatedAssets);
  useBoundStore((s) => s.characterArt);
  const { steps, secondsLeft, ready } = barReadiness();
  return (
    <Modal label="The bar isn't ready" onClose={onClose} small>
      <h3 style={{ marginTop: 0 }}>{ready ? 'The bar is ready' : "The bar isn't ready yet"}</h3>
      <p className="muted">
        Everyone who may sit across from you is drawn, posed, written and voiced ahead, so that the duel plays without a gap. {ready ? '' : `About ${aboutHowLong(secondsLeft).replace(/^about /, '')} left.`}
      </p>
      <ul className="bar-ready__steps">
        {steps.map((step) => (
          <li key={step.label}>
            <span>{step.label}</span>
            <small>{step.total > 1 ? `${step.done}/${step.total}` : step.done ? 'ready' : 'not yet'}</small>
          </li>
        ))}
      </ul>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
        <button className="btn btn--primary" onClick={onPrepare} title="Nothing is paid. It goes before all other background work, and you'll be told when it's ready.">
          Get the bar ready first
        </button>
        <button className="btn" onClick={onDecide} title="Pay now and get what the roll gives, without the duel.">
          Let the roll decide
        </button>
        <button className="btn btn--ghost" onClick={onClose}>
          Not now
        </button>
      </div>
    </Modal>
  );
}
