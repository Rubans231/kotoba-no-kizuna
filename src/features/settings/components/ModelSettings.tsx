import { RestoreModels } from './RestoreModels';
import { useEffect, useState } from 'react';
import { Download, FolderPlus, RefreshCw, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import type { EngineName } from '../../../core/types/engine';
import { changeEngineSettings } from '../../../lib/engines';
import { chooseModel, downloadModel, formatBytes, installComfyui, refreshModels, scanHardware } from '../../../lib/models';
import { changeSettings } from '../../../lib/settings';
import { ComfyInstallStatus, DownloadRow } from '../../setup/DownloadList';
import { NumberInput } from './NumberInput';
import '../../../panels.css';
import '../../setup/setup.css';

const KINDS: { engine: EngineName; name: string }[] = [
  { engine: 'llm', name: 'Language model' },
  { engine: 'voice', name: 'Voices' },
  { engine: 'hearing', name: 'Speech recognition' },
];

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** Which model each engine runs, from the models on this computer. */
function ChosenModels() {
  const found = useBoundStore((s) => s.foundModels);
  const { models, context } = useBoundStore((s) => s.settings.engines);
  return (
    <section className="card">
      <h3>Models in use</h3>
      {KINDS.map(({ engine, name }) => {
        const chosen = models[engine];
        const options = found.filter((m) => m.engine === engine);
        const missing = chosen && !options.some((m) => m.path === chosen);
        return (
          <label key={engine} className="setting">
            <span>{name}</span>
            <select className="field" value={chosen ?? ''} onChange={(e) => chooseModel(engine, e.target.value || undefined)}>
              <option value="">Automatic: the largest one found</option>
              {options.map((m) => (
                <option key={m.path} value={m.path} title={m.path}>
                  {m.name} ({formatBytes(m.sizeMb * 1_048_576)})
                </option>
              ))}
              {missing && <option value={chosen}>{fileName(chosen)} (not found)</option>}
            </select>
          </label>
        );
      })}
      <label className="setting">
        <span>
          Conversation length
          <small>Tokens the language model keeps in mind. More needs more memory.</small>
        </span>
        <NumberInput label="Conversation length in tokens" value={context ?? 16_384} min={2048} max={131_072} onChange={(tokens) => void changeEngineSettings({ context: tokens })} />
      </label>
    </section>
  );
}

/** Where models are looked for, besides the models folder. */
function ModelFolders() {
  const modelsDir = useBoundStore((s) => s.setupInfo?.modelsDir);
  const folders = useBoundStore((s) => s.settings.engines.modelFolders);
  const [path, setPath] = useState('');
  const setFolders = async (next: string[]) => {
    await changeEngineSettings({ modelFolders: next });
    await refreshModels();
  };
  const add = () => {
    const trimmed = path.trim();
    if (trimmed && !folders.includes(trimmed)) void setFolders([...folders, trimmed]);
    setPath('');
  };
  return (
    <section className="card">
      <h3>Where models are found</h3>
      <p className="muted">
        Any .gguf file in {modelsDir ?? 'the models folder'} shows up by itself, and so does one in a models folder next to the app. Add a folder or a file
        anywhere else:
      </p>
      {folders.map((folder) => (
        <div key={folder} className="row row--between">
          <code>{folder}</code>
          <button className="btn btn--icon" aria-label={`Stop looking in ${folder}`} onClick={() => void setFolders(folders.filter((f) => f !== folder))}>
            <X size={14} />
          </button>
        </div>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="field" style={{ flex: 1 }} placeholder="/path/to/models or /path/to/model.gguf" value={path} onChange={(e) => setPath(e.target.value)} />
        <button className="btn" disabled={!path.trim()}>
          <FolderPlus size={14} /> Add
        </button>
        <button type="button" className="btn btn--icon" aria-label="Look again" title="Look again" onClick={() => void refreshModels()}>
          <RefreshCw size={14} />
        </button>
      </form>
    </section>
  );
}

/** Models the app can download. */
function MoreModels() {
  const catalog = useBoundStore((s) => s.catalog);
  const found = useBoundStore((s) => s.foundModels);
  const downloads = useBoundStore((s) => s.downloads);
  if (!catalog) return null;
  return (
    <section className="card">
      <h3>Download models</h3>
      {KINDS.map(({ engine, name }) => (
        <div key={engine}>
          <p className="card-label">{name}</p>
          {catalog.models
            .filter((m) => m.engine === engine)
            .map((model) => {
              const have = found.some((f) => fileName(f.path) === model.file);
              const download = downloads[model.id];
              return download && !download.finished ? (
                <DownloadRow key={model.id} model={model} />
              ) : (
                <div key={model.id} className="row row--between setting">
                  <span>
                    {model.name}
                    <small>{formatBytes(model.bytes)}</small>
                  </span>
                  <button className="btn btn--small" disabled={have} onClick={() => void downloadModel(model)}>
                    {have ? 'On this computer' : <><Download size={13} /> Download</>}
                  </button>
                </div>
              );
            })}
        </div>
      ))}
    </section>
  );
}

/** The complete edition can install ComfyUI itself. */
function CharacterArtInstall() {
  const setupInfo = useBoundStore((s) => s.setupInfo);
  const install = useBoundStore((s) => s.comfyInstall);
  if (!setupInfo?.complete) return null;
  return (
    <section className="card">
      <h3>Character art</h3>
      {setupInfo.comfyuiInstalled ? (
        <p className="muted">ComfyUI is installed in the app's data folder.</p>
      ) : (
        <>
          <p className="muted">Installs ComfyUI with its nodes and the Anima models into the app's data folder: about 15 GB, 20 to 60 minutes. Needs a graphics card with 8 GB or more.</p>
          <button className="btn" disabled={install?.running} onClick={() => void scanHardware().then((scan) => installComfyui(scan.comfyuiGpu))}>
            {install?.error ? 'Continue installing' : 'Install character art'}
          </button>
        </>
      )}
      <ComfyInstallStatus />
    </section>
  );
}

export function ModelOptions() {
  useEffect(() => {
    void refreshModels();
  }, []);
  return (
    <>
      <RestoreModels />
      <ChosenModels />
      <ModelFolders />
      <MoreModels />
      <CharacterArtInstall />
      <section className="card">
        <h3>Presets</h3>
        <p className="muted" style={{ marginBottom: 12 }}>
          Look at this computer again and choose from Low, Medium, High and Ultra.
        </p>
        <button className="btn" onClick={() => changeSettings({ setupDone: false })}>
          Run the setup again
        </button>
      </section>
    </>
  );
}
