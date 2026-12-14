import { useBoundStore } from '../../../store/useBoundStore';
import { resolvePersona } from '../../../lib/personaResolver';
import { pauseLoraTraining, resumeLoraTraining } from '../../../lib/loraTraining';
import '../../../panels.css';

/**
 * What LoRA training is doing, with a pause or resume button. `compact` is for
 * the top bar, next to the Log button that already shows the progress: only the
 * button, and only while there is something to pause or resume.
 */
export function TrainingControls({ compact = false }: { compact?: boolean }) {
  const { loraEnabled, loraPaused } = useBoundStore((s) => s.settings);
  const active = useBoundStore((s) => s.activeLoraTraining);
  const status = useBoundStore((s) => s.loraTrainingStatus);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);

  if (!loraEnabled || (compact && !active && !loraPaused)) return null;

  const name = active && (resolvePersona(active, proceduralCharacters)?.displayName ?? active);
  const saving = loraPaused && active !== null;
  const text = saving
    ? `${name}: saving...`
    : loraPaused
      ? 'LoRA training paused'
      : name
        ? `${name}: ${status ?? 'preparing LoRA'}`
        : 'Nothing to train right now';

  return (
    <div className="row" style={{ fontSize: 12, color: '#8ab4f8' }}>
      {!compact && <span>{text}</span>}
      {loraPaused ? (
        <button className="btn btn--small" onClick={() => void resumeLoraTraining()}>
          {compact ? 'Resume LoRA' : 'Resume'}
        </button>
      ) : (
        active && (
          <button className="btn btn--small" onClick={() => void pauseLoraTraining()}>
            {compact ? 'Pause LoRA' : 'Pause'}
          </button>
        )
      )}
    </div>
  );
}
