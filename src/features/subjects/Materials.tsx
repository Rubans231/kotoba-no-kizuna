import { useState } from 'react';
import { FileText, Globe, Trash2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { Subject } from '../../core/types/subject';
import { isVideo, readLink } from '../../lib/harness/webTools';
import { MATERIAL_TYPES, readMaterialFile } from '../../lib/readFile';
import { addMaterial, removeMaterial } from '../../lib/subjectActions';

/** What the companions teach from: files, pasted text, web pages and videos. */
export function Materials({ subject }: { subject: Subject }) {
  const all = useBoundStore((s) => s.materials);
  const network = useBoundStore((s) => s.settings.network);
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const materials = all.filter((m) => m.subjectId === subject.id);

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h3>Material</h3>
      <p className="muted" style={{ marginBottom: 12 }}>
        Companions teach from this when it fits what you talk about, and name it as the source.
      </p>
      {materials.map((material) => (
        <details key={material.id} className="material">
          <summary>
            {material.url ? <Globe size={15} /> : <FileText size={15} />}
            <span>{material.title}</span>
            <small>{Math.max(1, Math.round(material.text.length / 1000))}k characters</small>
            <button className="btn btn--ghost btn--icon" aria-label={`Remove ${material.title}`} onClick={() => removeMaterial(material.id)}>
              <Trash2 size={15} />
            </button>
          </summary>
          {material.url && <p className="muted">{material.url}</p>}
          <pre>{material.text.slice(0, 4000)}</pre>
        </details>
      ))}

      <textarea className="field" rows={3} value={text} placeholder="Paste notes or text here" aria-label="Text to add" onChange={(e) => setText(e.target.value)} />
      <div className="row" style={{ margin: '8px 0 14px' }}>
        <button
          className="btn btn--small"
          disabled={!text.trim()}
          onClick={() => {
            const title = text.trim().split('\n')[0].slice(0, 60);
            addMaterial(subject.id, { title, url: '', text: text.trim() });
            setText('');
          }}
        >
          Add this text
        </button>
        <label className="btn btn--small" aria-disabled={busy}>
          Open files (PDF, text)
          <input
            type="file"
            accept={MATERIAL_TYPES}
            multiple
            hidden
            disabled={busy}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              void run(async () => {
                for (const file of files) addMaterial(subject.id, { title: file.name.replace(/\.\w+$/, ''), url: '', text: await readMaterialFile(file) });
              });
            }}
          />
        </label>
      </div>

      {network.enabled ? (
        <form
          className="row"
          style={{ flexWrap: 'nowrap' }}
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const page = await readLink(link.trim(), subject.language);
              addMaterial(subject.id, page);
              setLink('');
            });
          }}
        >
          <input className="field" type="url" value={link} placeholder="Link to a web page or YouTube video" aria-label="Link to add" onChange={(e) => setLink(e.target.value)} />
          <button className="btn" style={{ flexShrink: 0 }} disabled={busy || !link.trim()}>
            {busy ? 'Reading...' : isVideo(link) ? 'Add the transcript' : 'Add the page'}
          </button>
        </form>
      ) : (
        <p className="muted">Web pages and YouTube videos can be added once the internet is allowed in Settings, Network.</p>
      )}
      {error && (
        <p className="error-text" style={{ marginTop: 8 }}>
          {error}
        </p>
      )}
    </section>
  );
}
