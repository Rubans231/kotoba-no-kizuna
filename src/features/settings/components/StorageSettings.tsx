import { useEffect, useState } from 'react';
import { HardDrive, RefreshCw, Trash2 } from 'lucide-react';
import { formatBytes } from '../../../lib/models';
import { scanStorage, totalBytes, trim } from '../../../lib/storage';
import type { MediaFile, TrimPlan } from '../../../lib/storage';

type Part = 'unused' | 'archive' | 'comfy';

const PARTS: { id: Part; title: string; hint: (plan: TrimPlan) => string }[] = [
  { id: 'unused', title: 'Not used by anything', hint: () => 'Left over from renders that were redone, characters let go, and work files. Nothing in the app points to them.' },
  {
    id: 'archive',
    title: 'Old versions in the Archive',
    hint: () => 'Designs and images that were rejected or replaced. Only the Archive tab shows them; removing them removes them from it too.',
  },
  {
    id: 'comfy',
    title: "ComfyUI's copies",
    hint: (plan) =>
      `Every render also stays in ComfyUI's output${plan.comfyDir ? ` (${plan.comfyDir}/kotoba_app)` : ''}, and the references the app sent it in its input folder. The app keeps its own copy, so these are never used. Your own ComfyUI files are not touched.`,
  },
];

const size = (files: MediaFile[]) => formatBytes(totalBytes(files));

/** Settings > Storage: how much the generated media take, and removing what isn't used. */
export function StorageSettings() {
  const [plan, setPlan] = useState<TrimPlan | null>(null);
  const [chosen, setChosen] = useState<Record<Part, boolean>>({ unused: true, archive: false, comfy: true });
  const [state, setState] = useState<'scanning' | 'ready' | 'confirm' | 'trimming'>('scanning');
  const [freed, setFreed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scan = async () => {
    setState('scanning');
    setError(null);
    try {
      setPlan(await scanStorage());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setState('ready');
  };
  useEffect(() => {
    void scan();
  }, []);

  const selected = plan ? PARTS.filter((p) => chosen[p.id]).flatMap((p) => plan[p.id]) : [];
  const go = async () => {
    setState('trimming');
    try {
      const result = await trim(selected);
      setFreed(`Removed ${result.files} file${result.files === 1 ? '' : 's'}, ${formatBytes(result.bytes)} freed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    await scan();
  };

  return (
    <section className="card storage">
      <h3>
        <HardDrive size={16} /> Generated media
      </h3>
      {!plan ? (
        <p className="muted">{state === 'scanning' ? 'Looking at what is on disk...' : 'Nothing to show.'}</p>
      ) : (
        <>
          <p className="muted">
            In use: {plan.used.length} files, {size(plan.used)}. Every picture a companion, the shop or a banner shows stays.
          </p>
          {PARTS.map((part) => (
            <label key={part.id} className="storage__part">
              <input type="checkbox" checked={chosen[part.id]} disabled={plan[part.id].length === 0} onChange={(e) => setChosen((c) => ({ ...c, [part.id]: e.target.checked }))} />
              <span>
                <strong>
                  {part.title}: {plan[part.id].length} files, {size(plan[part.id])}
                </strong>
                <small>{part.hint(plan)}</small>
              </span>
            </label>
          ))}
          {state === 'confirm' ? (
            <div className="row">
              <button className="btn btn--danger" onClick={() => void go()}>
                <Trash2 size={14} /> Yes, delete {selected.length} files
              </button>
              <button className="btn" onClick={() => setState('ready')}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="row">
              <button className="btn btn--primary" disabled={selected.length === 0 || state !== 'ready'} onClick={() => setState('confirm')}>
                <Trash2 size={14} /> {state === 'trimming' ? 'Removing...' : `Remove ${size(selected)}`}
              </button>
              <button className="btn" disabled={state === 'scanning' || state === 'trimming'} onClick={() => void scan()}>
                <RefreshCw size={14} /> Look again
              </button>
            </div>
          )}
        </>
      )}
      {freed && <p className="storage__freed">{freed}</p>}
      {error && <p className="error-text">{error}</p>}
      <p className="muted" style={{ marginTop: 12, fontSize: 12 }}>
        Files made in the last 10 minutes always stay. LoRA training images and trained LoRAs aren't counted here.
      </p>
    </section>
  );
}
