import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { redrawSprite, spriteJob } from '../../../lib/studioActions';
import { ImagePreview } from './ImagePreview';
import './studio.css';

/** The sprite she stands in chats with, to look at before it is approved, and to have drawn again, with a change or as it is. */
export function ChatSprite({ characterId, editable }: { characterId: string; editable: boolean }) {
  const path = useBoundStore((s) => s.characterArt[characterId]?.spriteImagePath ?? null);
  const queued = useBoundStore((s) => s.artInFlight.includes(`${characterId}:sprite`));
  const job = useBoundStore((s) => s.studioJobs[spriteJob(characterId)]);
  const [change, setChange] = useState('');
  const [open, setOpen] = useState(false);
  const busy = queued || Boolean(job?.label);
  return (
    <>
      <h3>Chat sprite</h3>
      <div className="studio-sprite">
        <div className="image-tile">
          {path ? (
            <button className="image-tile__open" onClick={() => setOpen(true)}>
              <img src={artSrc(path) ?? ''} alt="" draggable={false} />
            </button>
          ) : (
            <div className="studio-sprite__none">{busy ? 'Being drawn...' : 'Not drawn yet'}</div>
          )}
          {path && busy && <div className="image-tile__note">Being drawn again...</div>}
        </div>
        {editable && (
          <form
            className="studio-sprite__side"
            onSubmit={(e) => {
              e.preventDefault();
              void redrawSprite(characterId, change.trim());
              setChange('');
            }}
          >
            <p className="muted">The picture used in chats and at the bar; for stories, poses of their own are drawn from the design. The faces and lip-sync are drawn over it.</p>
            <textarea className="studio-textarea" value={change} onChange={(e) => setChange(e.target.value)} placeholder="What to change (optional): hands behind the back, a warmer smile..." aria-label="What to change in the chat sprite" />
            <button className="btn btn--small" type="submit" disabled={busy}>
              <RotateCcw size={13} /> {path ? 'Draw it again' : 'Draw it'}
            </button>
            {job?.error && <p className="error-text">{job.error}</p>}
          </form>
        )}
      </div>
      {open && path && <ImagePreview path={path} caption="chat sprite" onClose={() => setOpen(false)} />}
    </>
  );
}
