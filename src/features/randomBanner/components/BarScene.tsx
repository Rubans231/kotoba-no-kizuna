import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { DoorOpen, Eye, Shield, Shuffle, SkipForward } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { canUse, cardsLocked, isStrong, newGame, peek, playRound, PASS_OUT } from '../../../lib/barGame';
import type { Card, Game, Side } from '../../../lib/barGame';
import { bendText } from '../../../lib/barLines';
import { TIERS, TIER_VOICE, allSlots, barLine, bendMoment, canVoice, reactionMoment, slotFor, tierOf, tierOfSlot, voiceLine } from '../../../lib/barScript';
import type { Moment, PoseLevel, Tier } from '../../../lib/barScript';
import { MOTIONS, barPose, temperamentOf } from '../../../lib/barScript';
import { artSrc } from '../../../lib/artUrl';
import type { Expression } from '../../../core/types/expression';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { playSfx } from '../../../lib/summon/sfx';
import { CharacterSprite } from '../../chat/components/CharacterSprite';
import type { CompanionPersona } from '../../../core/types/companion';
import { Scene3D } from '../../scene3d/Scene3D';
import { use3d } from '../../scene3d/use3d';
import type { BarParams, BarPulse } from '../../scene3d/scenes/bar';
import { SaidText } from '../../shell/SaidText';
import type { Said } from '../../../lib/immersion';
import './bar.css';

const loadBar = () => import('../../scene3d/scenes/bar').then((m) => m.barScene);

const CARDS: { id: Card; name: string; hint: string; icon: typeof Eye }[] = [
  { id: 'peek', name: 'Peek', hint: 'Look into one glass. What you see is true.', icon: Eye },
  { id: 'ward', name: 'Ward', hint: 'Your glass this round is only water.', icon: Shield },
  { id: 'swap', name: 'Swap', hint: 'You and she trade glasses before they are drunk.', icon: Shuffle },
];

/** What she says, for the voice; one line at a time. */
const LINE_ID = 'bar-duel';

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Without a voice, a line stays up as long as it takes to read. */
const readingMs = (text: string) => Math.min(4200, 900 + text.length * 45);

/** How often she changes how she moves, at each level: the drunker, the more restless. */
const RESTLESS: Record<Tier, number> = { sober: 0, tipsy: 4200, drunk: 2400 };

/**
 * Her lines, one after another: each plays whole (her own voice, made ahead,
 * at the pace of how drunk she is) and the next waits for it. `say` settles
 * when the line is over, so the game can wait for her.
 */
function useBarVoice(opponent: { characterId: string | null; persona?: CompanionPersona | null }, reduceMotion: boolean) {
  const [talk, setTalk] = useState<{ say: string; said: Said; language: string; mood: Expression; slot: string | null }>({ say: '', said: { say: '' }, language: '', mood: 'happy', slot: null });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);
  const id = opponent.characterId;

  // What isn't voiced yet is voiced now, in the order the duel gets to it.
  useEffect(() => {
    alive.current = true;
    const persona = opponent.persona;
    if (persona && canVoice()) {
      const order = [...allSlots()].sort((a, b) => TIERS.indexOf(tierOfSlot(a)) - TIERS.indexOf(tierOfSlot(b)));
      void (async () => {
        for (const slot of order) {
          if (!alive.current) return;
          if (!barLine(persona.characterId, slot).path) await voiceLine(persona, slot).catch(() => {});
        }
      })();
    }
    return () => {
      alive.current = false;
      void invoke('stop_speech').catch(() => {});
      useBoundStore.getState().setSpeaking(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Ends the line being said now: a click anywhere or Space. */
  const skipNow = useRef<() => void>(() => {});
  const skip = () => skipNow.current();

  const say = (slot: string, mood: Expression, waitForVoice = 0): Promise<void> => {
    const run = async () => {
      const skipped = new Promise<'skipped'>((resolve) => (skipNow.current = () => resolve('skipped')));
      if (!alive.current) return;
      let line = barLine(id, slot);
      // The first line may be worth a short wait for her voice.
      if (!line.path && waitForVoice && opponent.persona && canVoice()) {
        await Promise.race([voiceLine(opponent.persona, slot).catch(() => {}), sleep(waitForVoice)]);
        line = barLine(id, slot);
      }
      if (!alive.current || !line.text) return;
      setTalk({ say: line.text, said: line.said, language: line.language, mood, slot });
      const { settings, setSpeaking } = useBoundStore.getState();
      if (line.path) {
        setSpeaking({ id: LINE_ID, state: 'playing' });
        const speed = Math.min(2, (settings.voice.speed ?? 1) * TIER_VOICE[tierOfSlot(slot)].pace);
        const how = await Promise.race([invoke('play_voice_file', { path: line.path, volume: settings.voice.volume, speed }).catch(() => sleep(readingMs(line.text))), skipped]);
        if (how === 'skipped') void invoke('stop_speech').catch(() => {});
        if (alive.current) setSpeaking(null);
        if (how !== 'skipped') await sleep(reduceMotion ? 80 : 220);
      } else await Promise.race([sleep(reduceMotion ? 300 : readingMs(line.text)), skipped]);
      skipNow.current = () => {};
      // Between lines, once she's had a few, she can't stop smiling.
      if (alive.current && tierOfSlot(slot) !== 'sober') setTalk((t) => (t.slot === slot ? { ...t, mood: 'happy' } : t));
    };
    const done = queue.current.then(run);
    queue.current = done.catch(() => {});
    return done;
  };
  return { talk, say, skip };
}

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
export function BarScene({ fate, opponent, stakes, onDone, onLeave }: {
  fate: Side;
  /** The one across the bar; without a characterId, the house. `persona` gives her voice. */
  opponent: { characterId: string | null; name: string; persona?: CompanionPersona | null };
  stakes: string;
  onDone: (winner: Side) => void;
  /** The player walks out: the banner's roll decides instead. */
  onLeave?: () => void;
}) {
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  const art = useCompanionArt(opponent.characterId ?? '');
  const [game, setGame] = useState<Game>(() => newGame(fate));
  const [phase, setPhase] = useState<'choose' | 'resolving' | 'over'>('choose');
  const [peeking, setPeeking] = useState(false);
  const [armed, setArmed] = useState({ ward: false, swap: false });
  const [revealed, setRevealed] = useState<number[] | null>(null);
  const [marks, setMarks] = useState<{ you: number | null; her: number | null }>({ you: null, her: null });
  const [flash, setFlash] = useState<string | null>(null);
  const [shuffling, setShuffling] = useState(false);
  const finished = useRef(false);
  const wanted3d = use3d();
  const [flat, setFlat] = useState(false);
  const q3d = flat ? null : wanted3d;
  const [pulse, setPulse] = useState<BarParams['pulse']>(null);
  const react3d = (kind: BarPulse) => setPulse({ id: Date.now() + Math.random(), kind });
  // What her body does: drinks, flinches at a strong one, cheers, passes out.
  const [act, setAct] = useState<{ kind: 'idle' | 'drink' | 'hit' | 'cheer' | 'out'; id: number }>({ kind: 'idle', id: 0 });
  const doing = (kind: 'idle' | 'drink' | 'hit' | 'cheer' | 'out') => setAct({ kind, id: Date.now() + Math.random() });
  const speaking = useBoundStore((s) => s.speaking?.id === LINE_ID && s.speaking.state === 'playing');
  const [hic, setHic] = useState(0);
  const wait = (ms: number) => sleep(reduceMotion ? Math.min(ms, 120) : ms);
  const { talk, say: sayLine, skip } = useBarVoice(opponent, reduceMotion);
  const tier = tierOf(game.drunk.her);
  /** Says what fits a moment at her level; settles when she's done. */
  const say = (moment: Moment, mood: Expression, level: Tier = tier) => sayLine(slotFor(moment, level), mood);
  const [pose, setPose] = useState('stand');

  const label = opponent.name.toUpperCase().slice(0, 9);
  const locked = cardsLocked(game);

  const lookInGlass = (glass: number) => {
    const seen = peek(game, glass, Math.random);
    setGame(seen.game);
    setPeeking(false);
    playSfx('pop');
    void say('peek', isStrong(seen.dose) ? 'happy' : 'thinking');
  };

  const choose = async (glass: number) => {
    if (phase !== 'choose') return;
    if (peeking) return lookInGlass(glass);
    setPhase('resolving');
    playSfx('click');
    setMarks({ you: glass, her: null });
    // She picks hers while she says so; the glasses wait for her to finish.
    const choosing = say('choose', tier === 'sober' ? 'thinking' : 'happy');
    const result = playRound(game, glass, armed, Math.random);
    await wait(650);
    const her = result.events.find((e) => e.kind === 'pick');
    setMarks({ you: glass, her: her && her.kind === 'pick' ? her.glass : null });
    playSfx('click');
    await Promise.all([choosing, wait(550)]);
    if (armed.swap) {
      playSfx('whoosh');
      react3d('swap');
      setFlash('Swap!');
      await wait(700);
    }
    setRevealed(result.doses);
    playSfx('pop');
    // Both drink: she lifts her glass.
    doing('drink');
    await wait(1000);
    const hitYou = result.yours >= 20;
    const hitHer = result.hers >= 20;
    playSfx(hitYou ? 'red' : hitHer ? 'green' : 'miss');
    react3d(hitYou ? 'hitYou' : hitHer ? 'hitHer' : 'miss');
    setGame(result.game);
    setFlash(hitYou ? `You +${result.yours}` : hitHer ? `${opponent.name} +${result.hers}` : null);
    const now = tierOf(result.game.drunk.her);
    const reaction = reactionMoment(result.events, now);
    const out = result.game.loser;
    // Her body answers first, then her words, and the round waits for both.
    doing(hitHer ? (now === 'drunk' ? 'cheer' : 'hit') : hitYou && now !== 'sober' ? 'cheer' : 'idle');
    if (!out) await Promise.all([say(reaction.moment, reaction.mood, now), wait(1300)]);
    for (const event of result.events) {
      if (event.kind !== 'bend') continue;
      setFlash(bendText(event.bend));
      if (event.bend !== 'shuffle') await say(bendMoment(event.bend), 'happy', now);
    }
    setFlash(null);
    setRevealed(null);
    setMarks({ you: null, her: null });
    setArmed({ ward: false, swap: false });
    if (out) {
      setPhase('over');
      playSfx(out === 'her' ? 'win' : 'caught');
      react3d(out === 'her' ? 'win' : 'lose');
      if (out === 'her') {
        // A last mumble, then down she goes.
        doing('idle');
        await say(reaction.moment, reaction.mood, now);
        doing('out');
      } else {
        doing('cheer');
        await say(reaction.moment, reaction.mood, now);
      }
      return;
    }
    if (result.game.bends.includes('shuffle') && !game.bends.includes('shuffle')) {
      setShuffling(true);
      playSfx('spin');
      react3d('shuffle');
      await Promise.all([say('shuffle', 'happy', now), wait(900)]);
      setShuffling(false);
    }
    doing('idle');
    setPhase('choose');
  };

  // Her hello, once: worth a moment's wait for her voice.
  useEffect(() => {
    void sayLine(slotFor('start', 'sober'), 'happy', 2500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tipsy and drunk, she can't keep still, in her own way: a new motion every few seconds, faster the drunker.
  const temperament = opponent.persona ? temperamentOf(opponent.persona) : 'energetic';
  useEffect(() => {
    const every = RESTLESS[tier];
    if (reduceMotion || game.loser || !every || tier === 'sober') {
      setPose('stand');
      return;
    }
    const motions = MOTIONS[temperament][tier];
    setPose(motions[0]);
    const timer = window.setInterval(() => setPose((now) => {
      const others = motions.filter((p) => p !== now);
      return others[Math.floor(Math.random() * others.length)];
    }), every);
    return () => window.clearInterval(timer);
  }, [tier, reduceMotion, game.loser, temperament]);

  // The drunker she is, the more she hiccups.
  useEffect(() => {
    const drunk = game.drunk.her;
    if (drunk < 35 || reduceMotion || game.loser) return;
    const timer = window.setInterval(() => setHic((n) => n + 1), Math.max(1800, 6000 - drunk * 40));
    return () => window.clearInterval(timer);
  }, [game.drunk.her, game.loser, reduceMotion]);

  // 1, 2 and 3 pick a glass.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Space: on to the next line.
      if (e.key === ' ' && !(document.activeElement instanceof HTMLInputElement)) {
        e.preventDefault();
        skip();
        return;
      }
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

  // Her picture for how drunk she is (drawn ahead and loaded): tipsy, drunk, passed out.
  const level: PoseLevel | null = act.kind === 'out' ? 'out' : tier === 'sober' ? null : tier;
  const poses = (['tipsy', 'drunk', 'out'] as PoseLevel[]).map((l) => [l, artSrc(barPose(opponent.characterId, l))] as const).filter(([, src]) => src);
  const posed = Boolean(level && poses.some(([l]) => l === level));

  const seen = game.peeked;
  const barParams = useMemo<BarParams>(() => ({ drunk: game.drunk, pulse }), [game.drunk, pulse]);
  return (
    <div
      className={`bar ${q3d ? 'bar--3d' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="The duel"
      // A click anywhere but on a glass, a card or a button: on to the next line.
      onClick={(e) => !(e.target as HTMLElement).closest('button') && skip()}
    >
      {q3d ? <Scene3D quality={q3d} load={loadBar} params={barParams} onFail={() => setFlat(true)} style={{ zIndex: 0 }} /> : <div className="bar__windows" aria-hidden />}
      <header className="bar__head">
        <strong>{opponent.name}</strong>
        <span>{stakes}</span>
      </header>
      {onLeave && phase !== 'over' && (
        <button className="btn btn--small bar__leave" onClick={onLeave} title="Back to the app: the banner's roll decides your prize instead">
          <DoorOpen size={13} /> Leave
        </button>
      )}

      <div className={`bar__her bar__her--${talk.mood} bar__her--${act.kind} bar__her--${tier} ${posed ? 'bar__her--posed' : ''}`} style={{ '--drunk': Math.min(1, game.drunk.her / 100) } as CSSProperties}>
        <div className={`bar__body ${act.kind === 'idle' ? `bar__body--${pose}` : ''}`} key={`body-${act.kind === 'idle' ? 'idle' : act.id}`}>
          {opponent.characterId && (art.sprite ?? art.splash) ? (
            <div className="bar__stack">
              <div className={`bar__layer ${posed ? '' : 'bar__layer--on'}`}>
                <CharacterSprite characterId={opponent.characterId} fallback={art.sprite ?? art.splash} expression={act.kind === 'out' ? 'sad' : talk.mood} speaking={speaking && !posed} justReplied={false} className="bar__sprite" alt={posed ? '' : opponent.name} />
              </div>
              {poses.map(([l, src]) => (
                <img key={l} src={src!} alt={l === level ? opponent.name : ''} draggable={false} className={`bar__sprite bar__layer bar__posed ${l === level ? 'bar__layer--on' : ''} ${l === level && speaking ? 'bar__posed--talking' : ''}`} />
              ))}
            </div>
          ) : (
            <div className="bar__house" aria-hidden>🍷<span>{opponent.name}</span></div>
          )}
        </div>
        {act.kind === 'idle' && pose === 'toast' && !posed && (
          <span className="bar__held bar__held--toast" aria-hidden>
            <i />
          </span>
        )}
        {act.kind === 'idle' && pose === 'sing' && (
          <span className="bar__notes" aria-hidden>
            <b>♪</b><b>♫</b><b>♪</b>
          </span>
        )}
        {tier !== 'sober' && act.kind !== 'out' && (
          <span className={`bar__sparks bar__sparks--${tier}`} aria-hidden>
            <b>✦</b><b>♥</b><b>✧</b>{tier === 'drunk' && <><b>♥</b><b>✦</b></>}
          </span>
        )}
        {act.kind === 'drink' && (
          <span className="bar__held" key={`held-${act.id}`} aria-hidden>
            <i />
          </span>
        )}
        {hic > 0 && act.kind !== 'out' && <span className="bar__hic" key={`hic-${hic}`} aria-hidden>hic!</span>}
        {act.kind === 'out' && <span className="bar__zzz" aria-hidden>z z z</span>}
      </div>
      <div className="bar__say" aria-live="polite">
        {talk.say && <SaidText said={talk.said} language={talk.language} as="span" />}
      </div>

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
