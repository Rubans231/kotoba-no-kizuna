import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { artSrc } from '../../../lib/artUrl';
import type { ImageEdit } from '../../../lib/studioActions';
import type { StudioJob } from '../../../store/slices/createStudioSlice';
import { MaskCanvas } from './MaskCanvas';
import type { MaskCanvasHandle } from './MaskCanvas';
import './studio.css';

interface ImageEditorProps {
  path: string;
  job: StudioJob | undefined;
  onEdit: (edit: ImageEdit) => void;
  /** Whether redrawing the whole image without typing anything makes sense. */
  allowPlainRedraw?: boolean;
  /** Shown above the editing tools. */
  children?: ReactNode;
}

/** An image with a brush and a text box: redraw the painted part, or all of it. */
export function ImageEditor({ path, job, onEdit, allowPlainRedraw = false, children }: ImageEditorProps) {
  const maskRef = useRef<MaskCanvasHandle>(null);
  const [instructions, setInstructions] = useState('');
  const [brushSize, setBrushSize] = useState(40);
  const [erasing, setErasing] = useState(false);
  const [painted, setPainted] = useState(false);

  const busy = Boolean(job?.label);
  const canApply = !busy && (painted || allowPlainRedraw || instructions.trim() !== '');

  const apply = async () => {
    const mask = painted ? ((await maskRef.current?.toPng()) ?? null) : null;
    onEdit({ instructions, mask });
  };

  return (
    <div className="studio-review">
      <div className="studio-canvas">
        <MaskCanvas
          ref={maskRef}
          src={artSrc(path) ?? ''}
          brushSize={brushSize}
          erasing={erasing}
          disabled={busy}
          onPainted={setPainted}
        />
        {busy && <div className="studio-canvas__busy">{job?.label}...</div>}
      </div>

      <div className="studio-review__side">
        {children}
        <h3>Change something</h3>
        <p className="muted" style={{ marginBottom: 8 }}>
          Paint over the part to redraw, describe the change, or both. Nothing outside the painted part changes.
        </p>
        <div className="row" style={{ marginBottom: 8 }}>
          <button className={`btn btn--small ${erasing ? '' : 'btn--primary'}`} onClick={() => setErasing(false)}>
            Brush
          </button>
          <button className={`btn btn--small ${erasing ? 'btn--primary' : ''}`} onClick={() => setErasing(true)}>
            Eraser
          </button>
          <button className="btn btn--small" disabled={!painted} onClick={() => maskRef.current?.clear()}>
            Clear
          </button>
          <label className="row muted">
            Size
            <input type="range" min={8} max={120} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} />
          </label>
        </div>
        <textarea
          className="studio-textarea"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="e.g. short silver hair, red scarf instead of the necklace"
        />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn btn--primary" disabled={!canApply} onClick={() => void apply()}>
            {painted ? 'Redraw painted part' : 'Redraw whole picture'}
          </button>
        </div>
        {job?.error && (
          <p className="error-text" style={{ marginTop: 8 }}>
            {job.error}
          </p>
        )}
      </div>
    </div>
  );
}
