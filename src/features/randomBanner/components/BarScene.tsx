import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Shield, Shuffle, SkipForward } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { canUse, cardsLocked, isStrong, newGame, peek, playRound, PASS_OUT } from '../../../lib/barGame';
import type { Card, Game, Side } from '../../../lib/barGame';
import { bendText, react, start } from '../../../lib/barLines';
import type { Expression } from '../../../core/types/expression';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { playSfx } from '../../../lib/summon/sfx';
import { CharacterSprite } from '../../chat/components/CharacterSprite';
import { Scene3D } from '../../scene3d/Scene3D';
import { use3d } from '../../scene3d/use3d';
import type { BarParams, BarPulse } from '../../scene3d/scenes/bar';
import './bar.css';

const loadBar = () => import('../../scene3d/scenes/bar').then((m) => m.barScene);

const CARDS: { id: Card; name: string; hint: string; icon: typeof Eye }[] = [
  { id: 'peek', name: 'Peek', hint: 'Look into one glass. What you see is true.', icon: Eye },
  { id: 'ward', name: 'Ward', hint: 'Your glass this round is only water.', icon: Shield },
  { id: 'swap', name: 'Swap', hint: 'You and she trade glasses before they are drunk.', icon: Shuffle },
];

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function Meter({ label, value, side }: { label: string; value: number; side: Side }) {
  return (
    <div className={`bar__meter bar__meter--${side}`} aria-label={`${label}: ${value} of ${PASS_OUT}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <i><b style={{ height: `${Math.min(100, value) * 0.56}px` }} /></i>
    </div>
  );
}

/**
 * The duel of the Random banner, with `fate` already decided (see src/lib/barGame.ts):
 * `fate` is who wins. Calls `onDone` with the winner when the loser has passed out.
 */
export function BarScene({ fate, opponent, stakes, onDone }: {
  fate: Side;
  /** The one across the bar; without a characterId, the house. */
  opponent: { characterId: string | null; name: string };
  stakes: string;
  onDone: (winner: Side) => void;
}) {
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  const art = useCompanionArt(opponent.characterId ?? '');
  const [game, setGame] = useState<Game>(() => newGame(fate));
  const [phase, setPhase] = useState<'choose' | 'resolving' | 'over'>('choose');
  const [peeking, setPeeking] = useState(false);
  const [armed, setArmed] = useState({ ward: false, swap: false });
  const [revealed, setRevealed] = useState<number[] | null>(null);
  const [marks, setMarks] = useState<{ you: number | null; her: number | null }>({ you: null, her: null });
  const [talk, setTalk] = useState(() => start());
  const [flash, setFlash] = useState<string | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const finished = useRef(false);
  const wanted3d = use3d();
  const [flat, setFlat] = useState(false);
  const q3d = flat ? null : wanted3d;
  const [pulse, setPulse] = useState<BarParams['pulse']>(null);
  const react3d = (kind: BarPulse) => setPulse({ id: Date.now() + Math.random(), kind });
  const wait = (ms: number) => sleep(reduceMotion ? Math.min(ms, 120) : ms);

  const label = opponent.name.toUpperCase().slice(0, 9);
  const locked = cardsLocked(game);
  const say = (say: string, mood: Expression) => setTalk({ say, mood });

  const lookInGlass = (glass: number) => {
    const seen = peek(game, glass, Math.random);
    setGame(seen.game);
    setPeeking(false);
    playSfx('pop');
    say(isStrong(seen.dose) ? "You looked, didn't you... hee hee." : 'Peeking? How sneaky.', 'thinking');
  };

  const choose = async (glass: number) => {
    if (phase !== 'choose') return;
    if (peeking) return lookInGlass(glass);
    setPhase('resolving');
    playSfx('click');
    setMarks({ you: glass, her: null });
    say('Mm... let me choose mine.', 'thinking');
    const result = playRound(game, glass, armed, Math.random);
    await wait(650);
    const her = result.events.find((e) => e.kind === 'pick');
    setMarks({ you: glass, her: her && her.kind === 'pick' ? her.glass : null });
    playSfx('click');
    await wait(550);
    if (armed.swap) {
      playSfx('whoosh');
      react3d('swap');
      setFlash('Swap!');
      await wait(700);
    }
    setRevealed(result.doses);
    playSfx('pop');
    await wait(700);
    const hitYou = result.yours >= 20;
    const hitHer = result.hers >= 20;
    playSfx(hitYou ? 'red' : hitHer ? 'green' : 'miss');
    react3d(hitYou ? 'hitYou' : hitHer ? 'hitHer' : 'miss');
    setGame(result.game);
    setFlash(hitYou ? `You +${result.yours}` : hitHer ? `${opponent.name} +${result.hers}` : null);
    const reaction = react(result.events);
    say(reaction.say, reaction.mood);
    for (const event of result.events) if (event.kind === 'bend') setFlash(bendText(event.bend));
    await wait(1500);
    setFlash(null);
    setRevealed(null);
    setMarks({ you: null, her: null });
    setArmed({ ward: false, swap: false });
    if (result.game.loser) {
      setPhase('over');
      playSfx(result.game.loser === 'her' ? 'win' : 'caught');
      react3d(result.game.loser === 'her' ? 'win' : 'lose');
      return;
    }
    if (result.game.bends.includes('shuffle')) {
      setShuffling(true);
      playSfx('spin');
      react3d('shuffle');
      say(bendText('shuffle'), 'happy');
      await wait(900);
      setShuffling(false);
    }
    setPhase('choose');
  };

  // 1, 2 and 3 pick a glass.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '3' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const el = document.activeElement;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
        void choose(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, peeking, armed, game]);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone(game.loser === 'her' ? 'you' : 'her');
  };

  const seen = game.peeked;
  const barParams = useMemo<BarParams>(() => ({ drunk: game.drunk, pulse }), [game.drunk, pulse]);
  return (
    <div className={`bar ${q3d ? 'bar--3d' : ''}`} role="dialog" aria-modal="true" aria-label="The duel">
      {q3d ? <Scene3D quality={q3d} load={loadBar} params={barParams} onFail={() => setFlat(true)} style={{ zIndex: 0 }} /> : <div className="bar__windows" aria-hidden />}
      <header className="bar__head">
        <strong>{opponent.name}</strong>
        <span>{stakes}</span>
      </header>

      <div className={`bar__her bar__her--${talk.mood}`}>
        {opponent.characterId && (art.sprite ?? art.splash) ? (
          <CharacterSprite characterId={opponent.characterId} fallback={art.sprite ?? art.splash} expression={talk.mood} speaking={false} justReplied={phase === 'resolving'} className="bar__sprite" alt={opponent.name} />
        ) : (
          <div className="bar__house" aria-hidden>🍷<span>{opponent.name}</span></div>
        )}
      </div>
      <p className="bar__say" aria-live="polite">{talk.say}</p>

      <aside className="bar__board">
        <Meter label={label} value={game.drunk.her} side="her" />
        <Meter label="YOU" value={game.drunk.you} side="you" />
        <small>Round {game.round + 1}</small>
        {game.bends.length > 0 && (
          <ul className="bar__bends">{game.bends.map((b) => <li key={b} title={bendText(b)}>{b === 'chaser' ? 'Chaser' : b === 'shuffle' ? 'Shuffle' : 'Last orders'}</li>)}</ul>
        )}
      </aside>

      <div className={`bar__glasses ${shuffling ? 'bar__glasses--shuffle' : ''}`}>
        {[0, 1, 2].map((g) => {
          const dose = revealed ? revealed[g] : seen?.glass === g ? seen.dose : null;
          return (
            <button
              key={g}
              className={`bar__glass ${marks.you === g ? 'bar__glass--yours' : ''} ${marks.her === g ? 'bar__glass--hers' : ''} ${peeking ? 'bar__glass--peek' : ''} ${dose !== null && isStrong(dose) ? 'bar__glass--strong' : ''}`}
              disabled={phase !== 'choose'}
              onClick={() => void choose(g)}
              aria-label={`Glass ${g + 1}${dose !== null ? `, ${dose}` : ''}`}
            >
              <span className="bar__dose">{dose ?? '?'}</span>
              <span className="bar__cup" aria-hidden><i /></span>
              <small>{marks.you === g ? 'you' : marks.her === g ? 'her' : g + 1}</small>
            </button>
          );
        })}
      </div>

      {flash && <div className="bar__flash" key={flash}>{flash}</div>}

      <footer className="bar__cards">
        {phase === 'over' ? (
          <button className="btn btn--primary" onClick={finish} autoFocus>
            <SkipForward size={14} /> {game.loser === 'her' ? 'Claim your prize' : 'Take what is left'}
          </button>
        ) : (
          <>
            {CARDS.map(({ id, name, hint, icon: Icon }) => {
              const usable = phase === 'choose' && canUse(game, id) && (id !== 'peek' || !seen);
              const on = id === 'peek' ? peeking : armed[id as 'ward' | 'swap'];
              return (
                <button
                  key={id}
                  className={`bar__card ${on ? 'bar__card--on' : ''}`}
                  disabled={!usable}
                  title={locked ? 'Last orders: no more cards.' : game.hand.includes(id) ? hint : 'Used'}
                  onClick={() => (id === 'peek' ? setPeeking((p) => !p) : setArmed((a) => ({ ...a, [id]: !a[id as 'ward' | 'swap'] })))}
                >
                  <Icon size={15} /> {name}
                </button>
              );
            })}
            <span className="bar__tip">{peeking ? 'Pick the glass to look into.' : 'Pick a glass (1, 2, 3). Cards play with it.'}</span>
          </>
        )}
      </footer>
    </div>
  );
}
