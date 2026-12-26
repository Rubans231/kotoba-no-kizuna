import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Dices, Sparkles } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { daysLeft, calendarFrom, eventOn } from '../../../data/calendar';
import type { SeasonEvent } from '../../../data/calendar';
import { afterRoll, BOARD_SIZE, GENEROUS_AT, HARD_PITY, newBoard, ROLL_COST, roll, usable } from '../../../lib/board';
import type { BoardState } from '../../../lib/board';
import { changeSettings } from '../../../lib/settings';
import { isRandomRosterFull, RANDOM_BANNER_CONFIG } from '../../../lib/randomBanner';
import { claimReward } from '../../../lib/summon/claim';
import type { Claimed } from '../../../lib/summon/claim';
import { eventItem, rewardGlyph, rewardLabel, rewardRarity } from '../../../lib/summon/rewards';
import type { Reward } from '../../../lib/summon/rewards';
import { rollSeasonal, SEASONAL_COST, SEASONAL_HARD_PITY, SEASONAL_RATES } from '../../../lib/summon/seasonal';
import { bestRarity } from '../../../lib/summon/slides';
import type { BoardMove, SummonKind, SummonOutcome } from '../../../lib/summon/slides';
import { useBannerArt } from '../../../lib/useBannerArt';
import { RandomBannerScreen } from '../../randomBanner/components/RandomBannerScreen';
import { onSitDown, wantsSitDown } from '../../../lib/barStage';
import { SplashArt } from '../../art/components/SplashArt';
import { BoardView } from '../../summon/BoardView';
import { ChibiPawn } from './ChibiPawn';
import { ChibiRedraw } from './ChibiRedraw';
import { Board3D } from './Board3D';
import type { BoardFx } from './Board3D';
import { use3d } from '../../scene3d/use3d';
import { featuredNow, walkPose } from '../../../lib/chibi';
import type { ChibiPose } from '../../../lib/chibi';
import { playSfx } from '../../../lib/summon/sfx';
import { today } from '../../../lib/today';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { SummonAnimation } from '../../summon/SummonAnimation';
import '../../summon/summon.css';
import './gacha.css';

type Tab = 'standard' | 'seasonal' | 'random';

interface Playing {
  kind: SummonKind;
  outcome: SummonOutcome;
  ready: Promise<unknown>;
  board?: { tiles: Reward[]; move: BoardMove; generous: boolean };
  colors?: [string, string];
  pulled?: Promise<string | null | undefined>;
  done: () => void;
}

const RARITY_COLOR: Record<number, string> = { 3: '#8ab4f8', 4: '#d19cff', 5: 'var(--gold)' };

const outcomeOf = (reward: Reward): SummonOutcome => ({ rarity: rewardRarity(reward), glyph: rewardGlyph(reward), message: `${rewardGlyph(reward)} ${rewardLabel(reward)}` });

function ResultCard({ result }: { result: Claimed }) {
  return (
    <section className="gacha__result" style={{ borderColor: result.rarity ? RARITY_COLOR[result.rarity] : undefined }} aria-live="polite">
      {result.characterId ? <SplashArt characterId={result.characterId} width={150} /> : <div className="gacha__result-glyph" aria-hidden>{result.glyph}</div>}
      <div>
        {result.rarity && <div style={{ color: RARITY_COLOR[result.rarity] }}>{'★'.repeat(result.rarity)}</div>}
        <strong>{result.title}</strong>
        <p className="muted">{result.detail}</p>
      </div>
    </section>
  );
}

function Pity({ now, of, generousAt }: { now: number; of: number; generousAt?: number }) {
  return (
    <div className="gacha__pity" title={`${now} of ${of} rolls without a five-star`}>
      <span className="gacha__pity-bar"><i style={{ width: `${Math.min(100, (now / of) * 100)}%` }} />{generousAt ? <b style={{ left: `${(generousAt / of) * 100}%` }} /> : null}</span>
      <small>{now}/{of} to a guaranteed ★5</small>
    </div>
  );
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

type Show = (results: Claimed[]) => void;

function StandardPanel({ play, setResult, setError }: { play: (p: Omit<Playing, 'done'>) => Promise<void>; setResult: Show; setError: (e: string | null) => void }) {
  const profile = useBoundStore((s) => s.profile);
  const summon = useBoundStore((s) => s.settings.summon);
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  const spendGems = useBoundStore((s) => s.spendGems);
  const addGems = useBoundStore((s) => s.addGems);
  const featured = featuredNow(today());
  const art = useCompanionArt(featured.characterId);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<{ tiles: Reward[]; position: number; generous: boolean } | null>(null);
  const [pose, setPose] = useState<ChibiPose>('idle');
  const [hop, setHop] = useState(0);
  const [note, setNote] = useState<{ id: number; text: string; kind: 'modified' | 'landing' } | null>(null);
  const wanted3d = use3d();
  const [flat, setFlat] = useState(false);
  const q3d = flat ? null : wanted3d;
  const [fx, setFx] = useState<BoardFx>({ roll: null, landing: null, modified: 0 });
  const board: BoardState | null = usable(summon.board) ? summon.board : null;

  // The board is kept: made once, then only changed by rolling.
  useEffect(() => {
    if (!board) changeSettings({ summon: { ...useBoundStore.getState().settings.summon, board: newBoard() } });
  }, [board]);
  if (!board) return null;
  const shown = view ?? { tiles: board.tiles, position: board.position, generous: board.generous };
  const flash = (text: string, kind: 'modified' | 'landing') => setNote({ id: Date.now(), text, kind });
  const wait = (ms: number) => (reduceMotion ? Promise.resolve() : sleep(ms));

  /** The pawn walks `die` tiles from `from`, a hop each. */
  const walk = async (tiles: Reward[], from: number, die: number, generous: boolean, fast: boolean) => {
    for (let k = 1; k <= die; k++) {
      setPose(walkPose(k - 1));
      setHop((h) => h + 1);
      setView({ tiles, position: (from + k) % BOARD_SIZE, generous });
      playSfx('step');
      await wait(fast ? 150 : 330);
    }
  };

  /** n rolls, one after another, on the board itself. */
  const rollMany = async (n: number) => {
    if (busy || !profile) return;
    setError(null);
    const need = Math.max(0, n - board.freeRolls) * ROLL_COST;
    if (useBoundStore.getState().profile!.gems < need) return setError(`Not enough gems: ${n === 1 ? 'a roll costs' : `${n} rolls cost`} ${need || ROLL_COST}, you have ${useBoundStore.getState().profile!.gems}.`);
    setBusy(true);
    let current = board;
    const claims: Promise<Claimed>[] = [];
    const landed: Claimed[] = [];
    for (let i = 0; i < n; i++) {
      const free = current.freeRolls > 0;
      if (!free && !spendGems(ROLL_COST)) break;
      const rolled = roll(current);
      const paid: BoardState = free ? { ...current, freeRolls: current.freeRolls - 1 } : current;
      const next = afterRoll(paid, rolled);
      // Kept at once: closing the app during the animation loses nothing.
      changeSettings({ summon: { ...useBoundStore.getState().settings.summon, board: next } });
      const claimed = claimReward(rolled.reward);
      claimed.catch(() => { if (!free) addGems(ROLL_COST); });
      claims.push(claimed);
      playSfx('dice');
      setFx((f) => ({ ...f, roll: { id: Date.now(), die: rolled.die, fast: n > 1 } }));
      setPose('idle');
      await wait(n === 1 ? 700 : 250);
      await walk(rolled.tiles, current.position, rolled.die, current.generous, n > 1);
      playSfx('land');
      setFx((f) => ({ ...f, landing: { id: Date.now(), rarity: rewardRarity(rolled.reward) } }));
      const good = rolled.reward.kind === 'companion' || rolled.reward.kind === 'item';
      setPose(good ? 'jump' : 'idle');
      flash(`${rewardGlyph(rolled.reward)} ${rewardLabel(rolled.reward)}`, 'landing');
      await wait(n === 1 ? 900 : 380);
      try {
        landed.push(await claimed);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      if (next.seed !== current.seed) {
        // The board is rebuilt: after a five-star, or when it turns kind.
        playSfx('whoosh');
        flash(next.generous ? 'BOARD MODIFICATION' : 'A NEW BOARD', 'modified');
        setFx((f) => ({ ...f, modified: f.modified + 1 }));
        setView({ tiles: next.tiles, position: next.position, generous: next.generous });
        await wait(1300);
      }
      current = next;
    }
    setResult(landed);
    const tops = landed.filter((c) => c.rarity).map((c) => c.rarity as number);
    if (tops.length > 0) {
      setPose('cheer');
      // The reel stops on the rarest pulled.
      const best = [...landed].filter((c) => c.rarity && c.characterId).sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0))[0];
      await play({ kind: 'reveal', outcome: { rarity: bestRarity(tops) }, ready: Promise.all(claims.map((c) => c.catch(() => null))), pulled: Promise.resolve(best?.characterId) });
    } else if (n === 1 && landed[0]) {
      await play({ kind: 'reveal', outcome: outcomeOf(landed[0].reward), ready: Promise.resolve() });
    }
    setPose('idle');
    setView(null);
    setNote(null);
    setBusy(false);
  };

  const free = board.freeRolls;
  return (
    <div className="gacha__standard">
      <div className={`gacha__stage ${q3d ? 'gacha__stage--3d' : ''}`}>
        <div className="gacha__hud" aria-label="Pity">
          <div className="gacha__hud-line">Guaranteed ★5, <b>{featured.displayName}</b>, within roll {HARD_PITY} <em>{Math.min(board.pity, HARD_PITY)}/{HARD_PITY}</em></div>
          <div className="gacha__hud-line">
            {board.generous ? <>Board modified: kinder tiles until a ★5</> : <>Board modification after roll {GENEROUS_AT} <em>{Math.min(board.pity, GENEROUS_AT)}/{GENEROUS_AT}</em></>}
          </div>
          {free > 0 && <div className="gacha__hud-line">Free rolls <em>{free}</em></div>}
        </div>
        {q3d ? (
          <Board3D quality={q3d} tiles={shown.tiles} position={shown.position} generous={shown.generous} characterId={featured.characterId} displayName={featured.displayName} pose={pose} fx={fx} onFail={() => setFlat(true)} />
        ) : (
        <BoardView
          tilt
          tiles={shown.tiles}
          position={shown.position}
          generous={shown.generous}
          modified={note?.kind === 'modified'}
          pawn={<ChibiPawn characterId={featured.characterId} pose={pose} hopping={hop > 0 && pose.startsWith('walk')} key={hop > 0 && pose.startsWith('walk') ? hop : 'still'} />}
          center={
            <div className="gacha__landmark" aria-label={`Featured: ${featured.displayName}`}>
              <div className="gacha__landmark-ring">{art.avatar ?? art.sprite ? <img src={(art.avatar ?? art.sprite) as string} alt="" draggable={false} /> : <span aria-hidden>👑</span>}</div>
              <small>{featured.displayName}</small>
            </div>
          }
        />
        )}
        <ChibiRedraw characterId={featured.characterId} name={featured.displayName} disabled={busy} />
        {note && <div key={note.id} className={note.kind === 'modified' ? 'gacha__modified' : 'gacha__landing'} aria-live="polite">{note.text}</div>}
        <div className="gacha__rolls">
          <button className="gacha__rollbtn" disabled={busy} onClick={() => void rollMany(1)}>
            <span><Dices size={14} /> Roll ×1</span>
            <small>{free > 0 ? 'free' : `${ROLL_COST} gems`}</small>
          </button>
          <button className="gacha__rollbtn" disabled={busy} onClick={() => void rollMany(10)}>
            <span><Dices size={14} /> Roll ×10</span>
            <small>{Math.max(0, 10 - free) * ROLL_COST} gems</small>
          </button>
        </div>
      </div>
    </div>
  );
}

function SeasonalPanel({ play, setResult, setError }: { play: (p: Omit<Playing, 'done'>) => Promise<void>; setResult: (r: Claimed | null) => void; setError: (e: string | null) => void }) {
  const profile = useBoundStore((s) => s.profile);
  const summon = useBoundStore((s) => s.settings.summon);
  const companions = useBoundStore((s) => s.companions);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const spendGems = useBoundStore((s) => s.spendGems);
  const addGems = useBoundStore((s) => s.addGems);
  const now = new Date();
  const current = eventOn(now);
  const [viewing, setViewing] = useState<SeasonEvent>(current);
  const [busy, setBusy] = useState(false);
  const art = useBannerArt(viewing.id);
  const isNow = viewing.id === current.id;
  const gift = eventItem(viewing);
  const style = { '--c1': viewing.colors[0], '--c2': viewing.colors[1], backgroundImage: art ? `linear-gradient(90deg, rgba(8,8,16,0.85), rgba(8,8,16,0.25)), url(${art})` : undefined } as CSSProperties;

  const pull = async () => {
    if (busy || !profile) return;
    setError(null);
    if (isRandomRosterFull(companions, generated)) return setError(`Your generated roster is full (${RANDOM_BANNER_CONFIG.rosterCap}). Discard or wager one in the Random banner to make room.`);
    if (!spendGems(SEASONAL_COST)) return setError(`Not enough gems: a pull costs ${SEASONAL_COST}, you have ${profile.gems}.`);
    setBusy(true);
    const { reward, nextPity } = rollSeasonal(summon.seasonalPity, current);
    const claimed = claimReward(reward, current);
    claimed.catch(() => {});
    setResult(null);
    await play({ kind: 'lights', outcome: outcomeOf(reward), ready: claimed, colors: current.colors, pulled: claimed.then((c) => c.characterId) });
    try {
      setResult(await claimed);
      changeSettings({ summon: { ...useBoundStore.getState().settings.summon, seasonalPity: nextPity } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      addGems(SEASONAL_COST);
    }
    setBusy(false);
  };

  return (
    <div className="gacha__seasonal">
      <section className="gacha__hero" style={style}>
        <div className="gacha__hero-text">
          <span className="gacha__badge">{isNow ? `${daysLeft(now)} days left` : 'Coming in the calendar'}</span>
          <h3>{viewing.name}</h3>
          <p>{viewing.tagline}</p>
          <p className="muted">
            Companions made for this event wear: {viewing.outfit}.
          </p>
          <div className="gacha__rates">
            <span style={{ color: RARITY_COLOR[5] }}>★5 {Math.round(SEASONAL_RATES[5] * 100)}%</span>
            <span style={{ color: RARITY_COLOR[4] }}>★4 {Math.round(SEASONAL_RATES[4] * 100)}%</span>
            <span style={{ color: RARITY_COLOR[3] }}>★3 {Math.round(SEASONAL_RATES[3] * 100)}%</span>
            <span>Items 55%</span>
          </div>
          <div className="gacha__gift">
            🎁 <strong>{gift.name}</strong> <span className="muted">{gift.description} Only on this banner.</span>
          </div>
        </div>
        <div className="gacha__hero-action">
          <Pity now={summon.seasonalPity} of={SEASONAL_HARD_PITY} />
          <button className="btn btn--primary gacha__roll" disabled={busy || !isNow} onClick={() => void pull()}>
            <Sparkles size={16} /> {isNow ? `Summon (${SEASONAL_COST} gems)` : 'Not open yet'}
          </button>
          <small className="muted">One at a time: each companion is made for you, which can take a minute.</small>
        </div>
      </section>
      <div className="gacha__calendar" role="listbox" aria-label="The year's banners">
        {calendarFrom(now).map((event) => (
          <button
            key={event.id}
            role="option"
            aria-selected={event.id === viewing.id}
            className={`gacha__event ${event.id === viewing.id ? 'gacha__event--on' : ''}`}
            style={{ '--c1': event.colors[0], '--c2': event.colors[1] } as CSSProperties}
            onClick={() => setViewing(event)}
          >
            <strong>{event.name}</strong>
            <small>{event.id === current.id ? 'On now' : `from ${new Date(2000, event.start[0] - 1, event.start[1]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function GachaScreen() {
  const profile = useBoundStore((s) => s.profile);
  const [tab, setTab] = useState<Tab>(() => (wantsSitDown() ? 'random' : 'standard'));
  // "Sit down" on the notification that the bar is ready: to the Random banner.
  useEffect(() => onSitDown(() => setTab('random')), []);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [results, setResults] = useState<Claimed[]>([]);
  const [error, setError] = useState<string | null>(null);
  const current = eventOn(new Date());
  const art = useBannerArt(current.id);

  const play = (p: Omit<Playing, 'done'>) =>
    new Promise<void>((resolve) => setPlaying({ ...p, done: resolve })).then(() => setPlaying(null));

  const tabs: { id: Tab; title: string; sub: string; style?: CSSProperties }[] = [
    { id: 'standard', title: 'Standard Summon', sub: 'A board game. Roll the dice.' },
    { id: 'random', title: 'Random banner', sub: 'A drinking duel. Spend shards.' },
    {
      id: 'seasonal',
      title: current.name,
      sub: `Seasonal, ${daysLeft(new Date())} days left`,
      style: { '--c1': current.colors[0], '--c2': current.colors[1], backgroundImage: art ? `linear-gradient(90deg, rgba(8,8,16,0.8), rgba(8,8,16,0.3)), url(${art})` : undefined } as CSSProperties,
    },
  ];

  return (
    <div className="gacha">
      <div className="gacha__sticky">
      <header className="gacha__top">
        <h2>Summon</h2>
        <span className="gacha__money">💎 {profile?.gems ?? 0} <span className="muted">gems</span> · 🔹 {profile?.shards ?? 0} <span className="muted">shards</span></span>
      </header>
      <div className="gacha__tabs" role="tablist" aria-label="Banner">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`gacha__tab gacha__tab--${t.id} ${tab === t.id ? 'gacha__tab--on' : ''}`} style={t.style} onClick={() => { setTab(t.id); setResults([]); setError(null); }}>
            <strong>{t.title}</strong>
            <small>{t.sub}</small>
          </button>
        ))}
      </div>
      </div>

      {error && <p className="error-text">{error}</p>}
      {tab === 'standard' && <StandardPanel play={play} setResult={setResults} setError={setError} />}
      {tab === 'seasonal' && <SeasonalPanel play={play} setResult={(r) => setResults(r ? [r] : [])} setError={setError} />}
      {tab === 'random' && <RandomBannerScreen />}
      {results.length > 0 && tab !== 'random' && (results.length === 1 ? <ResultCard result={results[0]} /> : <div className="gacha__results">{results.map((r, i) => <ResultCard key={i} result={r} />)}</div>)}

      {playing && <SummonAnimation kind={playing.kind} outcome={playing.outcome} ready={playing.ready} board={playing.board} colors={playing.colors} pulled={playing.pulled} onDone={playing.done} />}
    </div>
  );
}
