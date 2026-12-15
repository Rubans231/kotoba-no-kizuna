import { RotateCcw, X } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { CatalogModel, Preset } from '../../core/types/models';
import { cancelComfyuiInstall, cancelDownload, catalogModel, downloadModel, formatBytes } from '../../lib/models';

/** One download, with its progress. */
export function DownloadRow({ model }: { model: CatalogModel }) {
  const download = useBoundStore((s) => s.downloads[model.id]);
  if (!download) return null;
  const percent = download.total ? (download.done / download.total) * 100 : 0;
  const running = !download.finished && !download.error;
  return (
    <div className="download">
      <div className="row row--between">
        <span>{model.name}</span>
        <span className="muted">
          {download.finished ? 'Done' : download.error ? 'Stopped' : `${formatBytes(download.done)} of ${formatBytes(download.total)}`}
          {running && (
            <button className="btn btn--icon" aria-label={`Stop downloading ${model.name}`} onClick={() => cancelDownload(model.id)}>
              <X size={14} />
            </button>
          )}
          {download.error && (
            <button className="btn btn--icon" aria-label={`Download ${model.name} again`} onClick={() => void downloadModel(model)}>
              <RotateCcw size={14} />
            </button>
          )}
        </span>
      </div>
      <div className="progress" role="progressbar" aria-label={model.name} aria-valuenow={Math.round(percent)} aria-valuemax={100}>
        <div style={{ width: `${percent}%` }} />
      </div>
      {download.error && <p className="error-text">{download.error}</p>}
    </div>
  );
}

/** What the art installation prints, and whether it is done. */
export function ComfyInstallStatus() {
  const install = useBoundStore((s) => s.comfyInstall);
  if (!install) return null;
  return (
    <div className="download">
      <div className="row row--between">
        <span>Character art: ComfyUI, its nodes and models</span>
        <span className="muted">
          {install.finished ? 'Done' : install.error ? 'Stopped' : 'Installing'}
          {install.running && (
            <button className="btn btn--icon" aria-label="Stop installing" onClick={cancelComfyuiInstall}>
              <X size={14} />
            </button>
          )}
        </span>
      </div>
      {install.error && <p className="error-text">{install.error}</p>}
      {install.lines.length > 0 && <pre className="setup__log">{install.lines.slice(-6).join('\n')}</pre>}
    </div>
  );
}

/** The downloads of a preset. */
export function DownloadList({ preset }: { preset: Preset }) {
  const models = [preset.llm, preset.voice, preset.hearing].map(catalogModel).filter((m): m is CatalogModel => Boolean(m));
  return (
    <div className="setup__downloads">
      {models.map((model) => (
        <DownloadRow key={model.id} model={model} />
      ))}
      <ComfyInstallStatus />
    </div>
  );
}
