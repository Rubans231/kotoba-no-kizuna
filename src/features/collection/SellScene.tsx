import type { CompanionPersona } from '../../core/types/companion';
import { aboutThem, genderOf } from '../../lib/gender';
import { useEffect, useMemo, useState } from 'react';
import { playSfx } from '../../lib/summon/sfx';
import { Scene3D } from '../scene3d/Scene3D';
import { use3d } from '../scene3d/use3d';
import './collection.css';

const loadSell = () => import('../scene3d/scenes/sell').then((m) => m.sellScene);

export interface Leaving {
  name: string;
  /** Her picture, if she has one. */
  image: string | null;
  /** Her sad face, if she has one. */
  sad: string | null;
  /** Who it is, for the words (lib/gender.ts). */
  persona?: Pick<CompanionPersona, 'visualTags'>;
}

interface Slide {
  caption: string;
  ms: number;
}

const SLIDES: Slide[] = [
  { caption: 'A figure in a long coat waits at the corner, hat low...', ms: 2600 },
  { caption: 'A pouch of shards changes hands.', ms: 2400 },
  { caption: 'Their hand closes around hers. She is taken away.', ms: 2800 },
  { caption: 'She walks away, one step at a time...', ms: 3400 },
  { caption: 'At the end of the street she stops, and looks back one last time.', ms: 3600 },
  { caption: 'Then she is gone.', ms: 2200 },
];

const src = (image: string | null) => image;

/** A widescreen slideshow of a sale: who takes her, and her walking off. The first few of those sold are shown. */
export function SellScene({ leaving, shards, onDone }: { leaving: Leaving[]; shards: number; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const shown = useMemo(() => leaving.slice(0, 3), [leaving]);
  const more = leaving.length - shown.length;
  const wanted3d = use3d();
  const [flat, setFlat] = useState(false);
  const q3d = flat ? null : wanted3d;
  const params = useMemo(() => ({ step: Math.min(step, SLIDES.length - 1), leaving: shown }), [step, shown]);

  useEffect(() => {
    if (step === 0) playSfx('whoosh');
    if (step >= SLIDES.length) return onDone();
    const timer = window.setTimeout(() => setStep((s) => s + 1), SLIDES[step].ms);
    return () => window.clearTimeout(timer);
  }, [step, onDone]);

  const slide = SLIDES[Math.min(step, SLIDES.length - 1)];
  return (
    <div className="scene" role="dialog" aria-label="Selling" onClick={() => setStep((s) => s + 1)}>
      <div className="scene__bar scene__bar--top" />
      <div className={`scene__stage scene__stage--${Math.min(step, SLIDES.length - 1)} ${q3d ? 'scene__stage--3d' : ''}`}>
        {q3d ? (
          <Scene3D quality={q3d} load={loadSell} params={params} onFail={() => setFlat(true)} />
        ) : (
        <>
        <div className="scene__street" />
        <div className="scene__shady" aria-hidden>
          <div className="scene__hat" />
          <div className="scene__coat" />
          <div className="scene__eyes" />
        </div>
        <div className="scene__row">
          {shown.map((who, i) => {
            const looking = step >= 4 && (who.sad ?? who.image);
            const image = step >= 4 ? (who.sad ?? who.image) : who.image;
            return (
              <div key={who.name} className={`scene__girl ${step >= 4 ? 'scene__girl--looks-back' : ''}`} style={{ '--i': i } as React.CSSProperties}>
                {image ? <img src={src(image) ?? ''} alt={who.name} draggable={false} /> : <div className="scene__shape">{looking ? '…' : who.name.slice(0, 1)}</div>}
                {step >= 4 && <span className="scene__tear" aria-hidden>💧</span>}
              </div>
            );
          })}
        </div>
        </>
        )}
        {step >= 1 && <div className="scene__shards">+{shards} shards</div>}
      </div>
      <p className="scene__caption" key={step}>
        {leaving.every((who) => genderOf(who.persona) === 'male') ? aboutThem(slide.caption, leaving[0]?.persona) : slide.caption}
        {more > 0 && step >= 3 ? ` (and ${more} more)` : ''}
      </p>
      <div className="scene__bar scene__bar--bottom" />
      <small className="scene__skip">Click to skip</small>
    </div>
  );
}
