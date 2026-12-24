import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { checkArt, describe, remakeMissing } from '../../lib/artCheck';
import type { ArtCheck } from '../../lib/artCheck';
import { generatedAssetsLoaded } from '../../lib/generation';
import { autoFixOn, setAutoFix } from '../../lib/recover';
import { notify } from '../../lib/notify';
import { Modal } from './Modal';

/** Once a run, even when React runs startup twice. */
let checked = false;

/**
 * At startup, looks for the pictures the app made that are no longer on disk
 * (deleted by hand, say, which shows as a "?"), and offers to make them again.
 * With "fix by itself" on, it just does.
 */
export function MissingArtDialog() {
  const [check, setCheck] = useState<ArtCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const autoFix = useBoundStore((s) => s.settings.autoFix);

  useEffect(() => {
    if (checked) return;
    checked = true;
    void (async () => {
      await generatedAssetsLoaded;
      const found = await checkArt().catch(() => null);
      if (!found || found.files === 0) return;
      if (autoFixOn()) {
        await remakeMissing(found);
        notify({ kind: 'done', title: 'Missing pictures', text: `${found.files} picture${found.files > 1 ? 's were' : ' was'} missing; they are being made again.` });
      } else setCheck(found);
    })();
  }, []);

  if (!check) return null;
  const close = () => setCheck(null);
  const redesign = check.characters.filter((c) => c.designLost).map((c) => c.name);
  return (
    <Modal label="Missing pictures" onClose={close} small>
      <div className="missing-art">
        <h3>
          <ImageOff size={18} /> Some pictures are missing
        </h3>
        <p className="muted">
          {check.files} picture{check.files > 1 ? 's' : ''} the app made {check.files > 1 ? 'are' : 'is'} no longer on disk (deleted or moved), so {check.files > 1 ? 'they show' : 'it shows'} as a "?". They can be drawn again:
        </p>
        <ul>
          {check.characters.map((c) => (
            <li key={c.characterId}>
              <strong>{c.name}</strong>: {describe(c)}
            </li>
          ))}
          {check.otherAssets.length > 0 && <li>{check.otherAssets.length} other picture{check.otherAssets.length > 1 ? 's' : ''} (shop, banners)</li>}
        </ul>
        {redesign.length > 0 && (
          <p className="muted">
            Nothing is left of {redesign.join(' and ')}'s design: it will be drawn again from {redesign.length > 1 ? 'their descriptions' : 'her description'}, for you to look at in the Studio.
          </p>
        )}
        <p className="muted">This uses ComfyUI in the background, like the rest of the art.</p>
        <label className="row" style={{ gap: 6, cursor: 'pointer', marginBottom: 12 }}>
          <input type="checkbox" checked={autoFix} onChange={(e) => setAutoFix(e.target.checked)} />
          <small>Fix problems like this by itself from now on</small>
        </label>
        <div className="row row--end">
          <button className="btn" onClick={close} disabled={busy}>
            Not now
          </button>
          <button
            className="btn btn--primary"
            disabled={busy}
            autoFocus
            onClick={async () => {
              setBusy(true);
              await remakeMissing(check);
              setBusy(false);
              close();
            }}
          >
            {busy ? 'Starting...' : 'Draw them again'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
