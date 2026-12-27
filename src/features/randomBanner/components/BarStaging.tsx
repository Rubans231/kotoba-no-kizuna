import { aboutThem } from '../../../lib/gender';
import { useEffect, useRef } from 'react';
import { DoorOpen, Loader2 } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { CompanionPersona } from '../../../core/types/companion';
import { useCompanionArt } from '../../../lib/useCompanionArt';
import { BAR_GROUP, aboutHowLong, preloadSeat, stageOf } from '../../../lib/barStage';
import { resumeGeneration } from '../../../lib/generation/queue';
import './bar.css';

/**
 * While the bar gets ready for her: what is made and what is left, about
 * how long, and a way out (the banner's roll then decides, without the
 * duel). Calls `onReady` once everything of hers is made and loaded.
 */
export function BarStaging({ persona, onReady, onLeave }: { persona: CompanionPersona | null; onReady: () => void; onLeave: () => void }) {
  // What the stage depends on.
  useBoundStore((s) => s.generatedAssets);
  useBoundStore((s) => s.characterArt);
  useBoundStore((s) => s.engines);
  const generation = useBoundStore((s) => s.generation);
  const paused = useBoundStore((s) => s.settings.generationPaused);
  const art = useCompanionArt(persona?.characterId ?? '');
  const { steps, ready, secondsLeft } = stageOf(persona);
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    // Her pictures decoded first, so that nothing pops in once it starts.
    void preloadSeat(persona).then(onReady);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const working = generation.running && generation.group === BAR_GROUP;
  const picture = art.sprite;
  return (
    <div className="bar bar-stage" role="dialog" aria-modal="true" aria-label="Getting the bar ready">
      <div className="bar__windows" aria-hidden />
      <div className="bar-stage__body">
        <div className="bar-stage__seat" aria-hidden>
          {picture ? <img src={picture} alt="" draggable={false} /> : <span>?</span>}
        </div>
        <h2>Someone is pulling up a stool...</h2>
        <p className="bar-stage__lead">
          {ready ? 'Pouring the first round.' : aboutThem(`The bar is getting ready for her: ${aboutHowLong(secondsLeft)} left.`, persona)}
        </p>
        <ul className="bar-stage__steps">
          {steps.map((step) => (
            <li key={step.part} className={step.done >= step.total ? 'bar-stage__step--done' : ''}>
              <span>{step.label}</span>
              <i>
                <b style={{ width: `${(step.done / step.total) * 100}%` }} />
              </i>
              <small>{step.total > 1 ? `${step.done}/${step.total}` : step.done ? 'ready' : ''}</small>
            </li>
          ))}
        </ul>
        <p className="bar-stage__now" role="status">
          {paused ? (
            <>
              Background generation is paused.{' '}
              <button className="btn btn--small" onClick={resumeGeneration}>
                Resume
              </button>
            </>
          ) : working ? (
            <>
              <Loader2 size={13} className="stories__spin" /> {generation.current}
            </>
          ) : generation.running ? (
            `Next, after: ${generation.current}`
          ) : ready ? (
            ''
          ) : (
            'Starting...'
          )}
        </p>
        <button className="btn bar-stage__leave" onClick={onLeave}>
          <DoorOpen size={14} /> Leave: let the roll decide your prize
        </button>
      </div>
    </div>
  );
}
