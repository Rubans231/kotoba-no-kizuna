import { useState } from 'react';
import { rollDesign } from '../../../lib/studioActions';

interface StartOverButtonsProps {
  characterId: string;
  disabled: boolean;
  /** Ask first, when there are training images to lose. */
  confirm: boolean;
}

export function StartOverButtons({ characterId, disabled, confirm }: StartOverButtonsProps) {
  const [asking, setAsking] = useState<{ newLook: boolean } | null>(null);

  const start = (options: { newLook: boolean }) => {
    if (confirm && !asking) return setAsking(options);
    setAsking(null);
    void rollDesign(characterId, options);
  };

  if (asking) {
    return (
      <div className="row">
        <span className="muted">Her current images move to the archive.</span>
        <button className="btn btn--danger" disabled={disabled} onClick={() => start(asking)}>
          Start over
        </button>
        <button className="btn" onClick={() => setAsking(null)}>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="row">
      <button
        className="btn"
        disabled={disabled}
        onClick={() => start({ newLook: true })}
        title="Invents different hair, clothes and colours. Needs the model server."
      >
        Random new look
      </button>
      <button
        className="btn"
        disabled={disabled}
        onClick={() => start({ newLook: false })}
        title="Draws the same description again"
      >
        Same look, new picture
      </button>
    </div>
  );
}
