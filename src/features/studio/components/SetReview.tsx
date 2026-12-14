import { useState } from 'react';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { approveSet, discardSetImages, editSetImage, fillSet } from '../../../lib/studioActions';
import { MIN_TRAINING_IMAGES, missingImages } from '../../../lib/trainingSet';
import type { StudioState } from '../../../core/types/studio';
import { ImageEditor } from './ImageEditor';
import { StartOverButtons } from './StartOverButtons';
import './studio.css';

interface TileProps {
  path: string;
  onOpen?: () => void;
  selected?: boolean;
  onSelect?: () => void;
}

function Tile({ path, onOpen, selected, onSelect }: TileProps) {
  const job = useBoundStore((s) => s.studioJobs[path]);
  return (
    <div className={`image-tile ${selected ? 'image-tile--selected' : ''}`}>
      <button className="image-tile__open" onClick={onOpen} disabled={!onOpen}>
        <img src={artSrc(path) ?? ''} alt="" loading="lazy" draggable={false} />
      </button>
      {onSelect && <input type="checkbox" aria-label="Select" checked={selected} onChange={onSelect} />}
      {job && <div className="image-tile__note">{job.label ? `${job.label}...` : 'Failed - open for details'}</div>}
    </div>
  );
}

/** The views and training images: read-only while they are drawn, then editable. */
export function SetReview({ state, editable }: { state: StudioState; editable: boolean }) {
  const { characterId, viewProfilePaths, trainingSetPaths } = state;
  const jobs = useBoundStore((s) => s.studioJobs);
  const [selection, setSelection] = useState<string[]>([]);
  const [openPath, setOpenPath] = useState<string | null>(null);

  const all = [...viewProfilePaths, ...trainingSetPaths.map((image) => image.path)];
  const selected = trainingSetPaths.map((image) => image.path).filter((path) => selection.includes(path));
  const busy = Boolean(jobs[characterId]?.label) || all.some((path) => jobs[path]?.label);
  const missing = missingImages(trainingSetPaths).length;
  const open = openPath && all.includes(openPath) ? openPath : null;

  const toggle = (path: string) =>
    setSelection((now) => (now.includes(path) ? now.filter((p) => p !== path) : [...now, path]));

  return (
    <>
      <h3>Front and back</h3>
      <div className="image-grid">
        {viewProfilePaths.map((path) => (
          <Tile key={path} path={path} onOpen={editable ? () => setOpenPath(path) : undefined} />
        ))}
      </div>

      <h3>Training images ({trainingSetPaths.length})</h3>
      {editable && (
        <div className="row" style={{ marginBottom: 10 }}>
          <button
            className="btn btn--small"
            onClick={() =>
              setSelection(selected.length === trainingSetPaths.length ? [] : trainingSetPaths.map((image) => image.path))
            }
          >
            {selected.length > 0 && selected.length === trainingSetPaths.length ? 'Select none' : 'Select all'}
          </button>
          <button
            className="btn btn--small btn--danger"
            disabled={selected.length === 0 || busy}
            onClick={() => {
              discardSetImages(characterId, selected);
              setSelection([]);
            }}
          >
            Discard selected ({selected.length})
          </button>
          {missing > 0 && (
            <button className="btn btn--small" disabled={busy} onClick={() => fillSet(characterId)}>
              Draw {missing} replacement{missing === 1 ? '' : 's'}
            </button>
          )}
          <span className="muted">Click an image to change it.</span>
        </div>
      )}
      <div className="image-grid">
        {trainingSetPaths.map(({ path }) => (
          <Tile
            key={path}
            path={path}
            selected={selected.includes(path)}
            onOpen={editable ? () => setOpenPath(path) : undefined}
            onSelect={editable ? () => toggle(path) : undefined}
          />
        ))}
      </div>

      {editable && (
        <div className="card" style={{ marginTop: 20 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button
              className="btn btn--primary"
              disabled={busy || trainingSetPaths.length < MIN_TRAINING_IMAGES}
              onClick={() => approveSet(characterId)}
            >
              Approve these images
            </button>
            <StartOverButtons characterId={characterId} disabled={busy} confirm />
          </div>
          {trainingSetPaths.length < MIN_TRAINING_IMAGES && (
            <p className="muted" style={{ marginTop: 8 }}>
              At least {MIN_TRAINING_IMAGES} images are needed.
            </p>
          )}
        </div>
      )}

      {open && editable && (
        <div className="modal" onClick={() => setOpenPath(null)}>
          <div className="modal__body" onClick={(e) => e.stopPropagation()}>
            <ImageEditor
              path={open}
              job={jobs[open]}
              allowPlainRedraw
              onEdit={(edit) => {
                void editSetImage(characterId, open, edit);
                setOpenPath(null);
              }}
            >
              <button className="btn btn--small" onClick={() => setOpenPath(null)}>
                Close
              </button>
            </ImageEditor>
          </div>
        </div>
      )}
    </>
  );
}
