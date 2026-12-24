import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import { artSrc } from '../../lib/artUrl';
import { featuredNow } from '../../lib/chibi';
import { resolvePersona } from '../../lib/personaResolver';
import { RARITY_EFFECTS } from '../../lib/summon/slides';
import { playSfx } from '../../lib/summon/sfx';
import { reelOrder, revealTimeline, summonLine, tickAt } from '../../lib/summon/reveal';
import { REEL } from '../../lib/summon/reel';
import { reelCharacters, splashCutout } from '../../lib/generation/splashCutouts';
import { today } from '../../lib/today';
import { speak } from '../../lib/voice/player';
import { voiceOf } from '../../lib/voice/voices';
import type { QualityProfile } from '../../lib/scene3d/quality';
import { Scene3D } from '../scene3d/Scene3D';

const loadReveal = () => import('../scene3d/scenes/reveal').then((m) => m.revealScene);

/** A figure when someone has no picture at all: head, shoulders, a skirt. */
const NOBODY = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 200"><circle cx="50" cy="34" r="22"/><path d="M28 60 Q50 52 72 60 L80 120 L94 196 H6 L20 120 Z"/></svg>',
)}`;

/** Her cut-out splash (or her transparent sprite) for the silhouette, and her splash art. */
function useArt() {
  const characterArt = useBoundStore((s) => s.characterArt);
  const studioStates = useBoundStore((s) => s.studioStates);
  useBoundStore((s) => s.generatedAssets);
  return useMemo(
    () => ({
      silhouette: (id: string) => artSrc(splashCutout(id)) ?? builtInArt(id)?.sprite ?? artSrc(characterArt[id]?.spriteImagePath),
      splash: (id: string) => builtInArt(id)?.splash ?? artSrc(characterArt[id]?.splashImagePath ?? studioStates[id]?.baseImagePath),
    }),
    [characterArt, studioStates],
  );
}

interface Props {
  rarity: 3 | 4 | 5;
  /** Who was pulled; null if it isn't known (then a figure, and only the stars). */
  characterId: string | null;
  quality: QualityProfile | null;
  /** Goes up with each skip: the first jumps to her splash, the next ends it. */
  skips: number;
  onFail: () => void;
  onDone: () => void;
}

/**
 * The reveal of a pull: silhouettes of the cast go by in time with the reel's
 * sound, slowing, and it stops on hers. Her silhouette fills in, and her
 * splash art takes the screen. The featured five-star speaks while it spins.
 */
export function Reveal({ rarity, characterId, quality, skips, onFail, onDone }: Props) {
  const reduceMotion = useBoundStore((s) => s.settings.ui.reduceMotion);
  const generated = useBoundStore((s) => s.proceduralCharacters);
  const art = useArt();
  const timeline = revealTimeline(rarity);
  const fx = RARITY_EFFECTS[rarity];
  const [t, setT] = useState(reduceMotion ? timeline.splash : -1);
  const startedAt = useRef(0);
  const offset = useRef(reduceMotion ? timeline.splash : 0);
  const done = useRef(onDone);
  done.current = onDone;

  const pulled = characterId ?? '__nobody__';
  const order = useMemo(() => {
    const others = reelCharacters().filter((id) => id !== characterId && art.silhouette(id));
    return reelOrder(others, pulled);
    // The order is drawn once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const imageOf = (id: string) => (id === '__nobody__' ? NOBODY : (art.silhouette(id) ?? NOBODY));
  const name = characterId ? (resolvePersona(characterId, generated)?.displayName ?? '') : '';
  const splash = characterId ? art.splash(characterId) : null;

  // Every picture loaded before the reel starts, so that none comes in late; a second at most.
  useEffect(() => {
    if (reduceMotion) return;
    const sources = [...new Set(order.map(imageOf)), ...(splash ? [splash] : [])];
    const loads = sources.map((src) => new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = image.onerror = () => resolve();
      image.src = src;
    }));
    let live = true;
    void Promise.race([Promise.all(loads), new Promise((r) => setTimeout(r, 1000))]).then(() => {
      if (!live) return;
      startedAt.current = performance.now();
      setT(0);
      playSfx('reel');
      // The featured five-star greets while the reel spins for her.
      if (rarity === 5 && characterId && characterId === featuredNow(today()).characterId) {
        const { settings, proceduralCharacters } = useBoundStore.getState();
        void speak({ id: 'summon-line', text: summonLine(), voice: voiceOf(characterId, settings.voice.voices, proceduralCharacters), language: '' });
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The clock: a frame at a time, in seconds since the reel started.
  useEffect(() => {
    if (t < 0 && !reduceMotion) return;
    let raf = 0;
    const frame = () => {
      // Development: the animation lab can hold it at a second, for screenshots.
      const held = import.meta.env.DEV ? (window as { __revealTime?: number }).__revealTime : undefined;
      const now = held ?? (reduceMotion ? timeline.splash : (performance.now() - startedAt.current) / 1000 + offset.current);
      setT(now);
      if (now >= timeline.total) return done.current();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t < 0]);

  // Her splash's sound as it comes in.
  const splashing = t >= timeline.splash;
  useEffect(() => {
    if (splashing) playSfx(fx.sfx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [splashing]);

  // Skip: to her splash first, then to the end.
  const lastSkips = useRef(skips);
  useEffect(() => {
    if (skips === lastSkips.current) return;
    lastSkips.current = skips;
    if (t < timeline.splash) offset.current += timeline.splash - t;
    else done.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skips]);

  const tick = t < 0 ? -1 : Math.min(order.length - 1, tickAt(t));
  const locked = t >= timeline.stop;
  const filled = t >= timeline.fill;
  const showing = tick < 0 ? null : order[tick];
  const style = { '--fx': fx.color } as CSSProperties;
  const params = useMemo(() => ({ rarity, tick, locked }), [rarity, tick, locked]);

  return (
    <div className={`reveal reveal--${rarity}`} style={style}>
      {quality && <Scene3D quality={quality} load={loadReveal} params={params} onFail={onFail} />}
      {!quality && <div className="reveal__flat" aria-hidden />}
      {showing && !splashing && (
        <div className="reveal__stage" aria-hidden>
          <img
            key={tick}
            className={`reveal__silhouette ${locked ? 'reveal__silhouette--locked' : ''} ${filled ? 'reveal__silhouette--filled' : ''} ${tick >= REEL.ticks.length - 8 ? 'reveal__silhouette--slow' : ''}`}
            src={imageOf(showing)}
            alt=""
            draggable={false}
          />
        </div>
      )}
      {splashing && (
        <div className="reveal__splash" aria-live="polite">
          {splash && <img className="reveal__splash-bg" src={splash} alt="" aria-hidden draggable={false} />}
          {splash ? <img className="reveal__splash-art" src={splash} alt={name} draggable={false} /> : <img className="reveal__splash-art reveal__splash-art--figure" src={imageOf(pulled)} alt={name} draggable={false} />}
          <div className="reveal__card">
            <div className="reveal__stars">{fx.label}</div>
            {name && <div className="reveal__name">{name}</div>}
          </div>
        </div>
      )}
      <div className="reveal__sr" aria-live="polite">
        {locked ? `${fx.label} ${name}` : ''}
      </div>
    </div>
  );
}
