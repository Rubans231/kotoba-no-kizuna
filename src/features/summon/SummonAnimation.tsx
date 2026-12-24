import { useEffect, useMemo, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { playSfx } from '../../lib/summon/sfx';
import { confetti, RARITY_EFFECTS, slidesFor } from '../../lib/summon/slides';
import type { BoardMove, Slide, SummonKind, SummonOutcome } from '../../lib/summon/slides';
import type { Reward } from '../../lib/summon/rewards';
import { BoardView } from './BoardView';
import { Scene3D } from '../scene3d/Scene3D';
import { use3d } from '../scene3d/use3d';
import type { QualityProfile } from '../../lib/scene3d/quality';
import { ITEM_REVEAL_S, REVEAL_TIMING } from '../../lib/scene3d/timelines';
import './summon.css';

const loadReveal = () => import('../scene3d/scenes/reveal').then((m) => m.revealScene);
const loadLights = () => import('../scene3d/scenes/lights').then((m) => m.lightsScene);

/** Without an event: a summer festival's lanterns. */
const FESTIVAL: [string, string] = ['#ff8a5c', '#2a1840'];

interface Props {
  kind: SummonKind;
  outcome: SummonOutcome;
  /** Settles when what was pulled is ready to be shown (e.g. a generated companion). */
  ready?: Promise<unknown>;
  /** The board and the roll, for the board game. */
  board?: { tiles: Reward[]; move: BoardMove; generous: boolean };
  /** The colours of the seasonal event, for its scene. */
  colors?: [string, string];
  onDone: () => void;
}

function Track({ slide }: { slide: Slide }) {
  return (
    <div className="summon__track" aria-hidden>
      <span className={`summon__light summon__light--${slide.light ?? 'red'}`} />
      <div className="summon__lane">
        <span className="summon__runner" style={{ left: `${(slide.progress ?? 0) * 88}%` }}>🏃</span>
        <span className="summon__finish">🏁</span>
      </div>
    </div>
  );
}

function Chamber({ slide }: { slide: Slide }) {
  return (
    <div className="summon__chamber" style={{ transform: `rotate(${(slide.chamber ?? 0) * 60 + (slide.id === 'spin' ? 1080 : 0)}deg)` }} aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={i === 0 ? 'summon__round summon__round--loaded' : 'summon__round'} style={{ transform: `rotate(${i * 60}deg) translateY(-44px)` }} />
      ))}
    </div>
  );
}

/** The reveal of what was pulled: bigger and longer the rarer it is. */
function Reveal({ rarity }: { rarity: 3 | 4 | 5 }) {
  const fx = RARITY_EFFECTS[rarity];
  const pieces = useMemo(() => confetti(fx.particles), [fx.particles]);
  return (
    <div className={`summon__reveal summon__reveal--${rarity} ${fx.shake ? 'summon__shake' : ''}`} style={{ '--fx': fx.color } as React.CSSProperties}>
      {fx.rays && <div className="summon__rays" />}
      {fx.flash && <div className="summon__flash" />}
      <div className="summon__stars">{fx.label}</div>
      <div className="summon__burst" />
      {pieces.map((p, i) => (
        <span key={i} className="summon__confetti" style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.seconds}s`, width: p.size, height: p.size, background: `hsl(${rarity === 5 ? 40 + (p.hue % 30) : p.hue}, 90%, 65%)` }} />
      ))}
    </div>
  );
}

/**
 * A summon, before its result: slides, each with its sound, then the reveal.
 * Click or Escape skips ahead. The result is shown by the page when this ends.
 */
export function SummonAnimation({ kind, outcome, ready, board, colors, onDone }: Props) {
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  const wanted3d = use3d();
  const [flat, setFlat] = useState(false);
  const q3d: QualityProfile | null = flat ? null : wanted3d;
  const slides = useMemo(() => slidesFor(kind, outcome, board?.move), [kind, outcome, board]);
  const [index, setIndex] = useState(reduceMotion ? slides.length : 0);
  const [phase, setPhase] = useState<'slides' | 'waiting' | 'reveal' | 'card'>(reduceMotion ? 'waiting' : 'slides');
  const done = useRef(onDone);
  done.current = onDone;
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    done.current();
  };

  // The reveal's scene loads while the slides play, so it starts without a hitch.
  useEffect(() => {
    if (q3d) void loadReveal().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One slide after another.
  useEffect(() => {
    if (phase !== 'slides') return;
    const slide = slides[index];
    if (!slide) return setPhase('waiting');
    if (slide.sfx) playSfx(slide.sfx);
    const timer = window.setTimeout(() => setIndex(index + 1), slide.ms);
    return () => window.clearTimeout(timer);
  }, [phase, index, slides]);

  // What was pulled may still be being made.
  useEffect(() => {
    if (phase !== 'waiting') return;
    let current = true;
    // If it can't be made there is nothing to reveal: the page tells why.
    void Promise.resolve(ready).then(
      () => current && (outcome.rarity ? setPhase('reveal') : outcome.message ? setPhase('card') : void window.setTimeout(finish, 700)),
      () => current && finish(),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // The reveal stays for as long as its rarity deserves.
  useEffect(() => {
    if (phase !== 'reveal' || !outcome.rarity) return;
    const fx = RARITY_EFFECTS[outcome.rarity];
    if (!q3d) {
      playSfx(fx.sfx);
      const timer = window.setTimeout(finish, fx.ms);
      return () => window.clearTimeout(timer);
    }
    // In 3D the crystal charges first: its sound when it bursts.
    const timing = REVEAL_TIMING[outcome.rarity];
    playSfx('whoosh');
    const timers = [window.setTimeout(() => playSfx(fx.sfx), timing.charge * 1000), window.setTimeout(finish, timing.total * 1000)];
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Something that is not a companion: a card for a moment.
  useEffect(() => {
    if (phase !== 'card') return;
    playSfx('win');
    const timer = window.setTimeout(finish, q3d ? ITEM_REVEAL_S * 1000 : 1800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const skip = () => {
    if (phase === 'slides') setPhase('waiting');
    else if (phase === 'reveal' || phase === 'card') finish();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        skip();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const slide: Slide = slides[Math.min(index, slides.length - 1)] ?? { id: 'none', glyph: '', caption: '', ms: 0 };
  const lightsParams = useMemo(
    () => ({ slide: { id: slide.id, light: slide.light ?? ('red' as const), progress: slide.progress ?? 0 }, colors: colors ?? FESTIVAL, waiting: phase === 'waiting' }),
    [slide.id, slide.light, slide.progress, colors, phase],
  );
  return (
    <div className={`summon summon--${kind}`} role="dialog" aria-modal="true" aria-label="Summoning" onClick={skip}>
      {q3d && (phase === 'reveal' || phase === 'card') && (
        <Scene3D key={phase} quality={q3d} load={loadReveal} params={{ rarity: phase === 'reveal' ? outcome.rarity : null }} onFail={() => setFlat(true)} />
      )}
      {phase === 'reveal' && outcome.rarity ? (
        q3d ? <div className="summon__reveal3d" aria-label={RARITY_EFFECTS[outcome.rarity].label} /> : <Reveal rarity={outcome.rarity} />
      ) : phase === 'card' ? (
        <div className={`summon__stage ${q3d ? 'summon__stage--over3d' : ''}`}>
          <div className="summon__glyph" aria-hidden>{outcome.glyph ?? '🎁'}</div>
          <p className="summon__caption">{outcome.message}</p>
        </div>
      ) : kind === 'lights' && q3d ? (
        <>
          <Scene3D quality={q3d} load={loadLights} params={lightsParams} onFail={() => setFlat(true)} />
          <div className="summon__hud3d">
            <p className={`summon__caption summon__caption--${slide.light ?? 'red'}`} key={slide.id} aria-live="polite">{phase === 'waiting' ? (outcome.rarity || outcome.message ? 'Almost ready...' : 'Nothing this time.') : slide.caption}</p>
            <div className="summon__dots" aria-hidden>
              {slides.map((s, i) => (
                <i key={s.id} className={i <= index ? 'summon__dot summon__dot--on' : 'summon__dot'} />
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="summon__stage" key={slide.id}>
          <div className="summon__glyph" aria-hidden>{slide.glyph}</div>
          {kind === 'board' && board && <BoardView tiles={board.tiles} position={slide.tile ?? board.move.from} generous={board.generous} size="small" />}
          {kind === 'lights' && <Track slide={slide} />}
          {kind === 'roulette' && <Chamber slide={slide} />}
          <p className="summon__caption" aria-live="polite">{phase === 'waiting' ? (outcome.rarity || outcome.message ? 'Almost ready...' : 'Nothing this time.') : slide.caption}</p>
          <div className="summon__dots" aria-hidden>
            {slides.map((s, i) => (
              <i key={s.id} className={i <= index ? 'summon__dot summon__dot--on' : 'summon__dot'} />
            ))}
          </div>
        </div>
      )}
      <button className="summon__skip btn btn--small" onClick={(e) => { e.stopPropagation(); skip(); }}>
        <SkipForward size={13} /> Skip
      </button>
    </div>
  );
}
