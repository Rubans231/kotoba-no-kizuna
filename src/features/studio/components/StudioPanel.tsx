import { aboutThem } from '../../../lib/gender';
import { useState } from 'react';
import { changeSettings } from '../../../lib/settings';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { hasBuiltInArt } from '../../../data/companionArt';
import { resolvePersona, usePersona } from '../../../lib/personaResolver';
import { approveDesign, editDesign, reopenSet, retryStudio, stopDrawingSet } from '../../../lib/studioActions';
import { lookOf, referenceImages } from '../../../lib/studioState';
import { EMOTIONS, MIN_EMOTIONS } from '../../../lib/emotionSet';
import { ImagePreview } from './ImagePreview';
import { MIN_TRAINING_IMAGES, TRAINING_SET_SIZE } from '../../../lib/trainingSet';
import { needsReview } from '../../../core/types/studio';
import type { StudioState } from '../../../core/types/studio';
import type { CompanionPersona } from '../../../core/types/companion';
import { ImageEditor } from './ImageEditor';
import { SetReview } from './SetReview';
import { ChatSprite } from './ChatSprite';
import { StartOverButtons } from './StartOverButtons';
import { FixButton } from '../../shell/FixButton';
import '../../../panels.css';
import './studio.css';

/** What a stage is called; training images are only made for LoRA training. */
const stageLabel = (stage: StudioState['stage'], lora: boolean): string =>
  ({
    design: 'drawing the design',
    design_review: 'design to review',
    training_set: lora ? 'drawing training images' : 'drawing chat sprites',
    set_review: lora ? 'images to review' : 'chat sprites to review',
    ready: 'ready',
  })[stage];

function CharacterStudio({ persona, state }: { persona: CompanionPersona; state: StudioState }) {
  const of = (text: string) => aboutThem(text, persona);
  const { characterId, stage } = state;
  const job = useBoundStore((s) => s.studioJobs[characterId]);
  const loraEnabled = useBoundStore((s) => s.settings.loraEnabled);
  const [preview, setPreview] = useState<string | null>(null);
  const [always, setAlways] = useState(false);
  const [warn, setWarn] = useState(false);
  const busy = Boolean(job?.label);
  const jobStatus = (
    <>
      {job?.label && <p className="muted">{job.label}...</p>}
      {job?.error && <p className="error-text">{job.error}</p>}
    </>
  );

  return (
    <>
      {state.errorMessage && (
        <div className="card">
          <p className="error-text" style={{ marginBottom: 8 }}>
            Stopped: {state.errorMessage}
          </p>
          <button className="btn" onClick={() => retryStudio(characterId)}>
            Try again
          </button>
          <FixButton error={state.errorMessage} retry={() => retryStudio(characterId)} />
        </div>
      )}

      {stage === 'design' && (
        <div className="studio-placeholder">{state.errorMessage ? 'No picture yet' : of('Drawing her design...')}</div>
      )}

      {stage === 'design_review' && state.baseImagePath && (
        <ImageEditor
          key={characterId}
          path={state.baseImagePath}
          job={job}
          onEdit={(edit) => void editDesign(characterId, edit)}
        >
          <h3 style={{ marginTop: 0 }}>{of('Do you like her?')}</h3>
          <p className="muted" style={{ marginBottom: 12 }}>
            {lookOf(persona, state).prompt}
          </p>
          <div className="row" style={{ marginBottom: 8 }}>
            <button
              className="btn btn--primary"
              disabled={busy}
              onClick={() => {
                if (always) setWarn(true);
                else approveDesign(characterId);
              }}
            >
              {of(loraEnabled ? 'Yes, draw her training images' : 'Yes, draw her chat sprites')}
            </button>
          </div>
          <label className="row" style={{ cursor: 'pointer', marginBottom: 8 }}>
            <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />
            Do this for every character from now on, without asking
          </label>
          <StartOverButtons characterId={characterId} disabled={busy} confirm={false} />
          {warn && (
            <div className="modal" role="dialog" aria-label="Automatic characters" onClick={() => setWarn(false)}>
              <div className="modal__body card" onClick={(e) => e.stopPropagation()}>
                <h3>Create characters automatically?</h3>
                <p style={{ margin: '8px 0' }}>
                  From now on every new character is approved as soon as they are drawn, with no chance to look first.
                </p>
                <p className="muted" style={{ marginBottom: 12 }}>
                  To go back to checking each one: Settings, then Character art, then turn off &ldquo;Create characters automatically&rdquo;.
                </p>
                <div className="row">
                  <button
                    className="btn btn--primary"
                    onClick={() => {
                      void changeSettings({ autoStudio: true });
                      setWarn(false);
                      approveDesign(characterId);
                    }}
                  >
                    Turn it on
                  </button>
                  <button className="btn" onClick={() => setWarn(false)}>
                    Not now
                  </button>
                </div>
              </div>
            </div>
          )}
        </ImageEditor>
      )}

      {stage === 'training_set' && (
        <>
          <div className="row">
            <span>
              {state.trainingSetPaths.length} of {loraEnabled ? TRAINING_SET_SIZE : EMOTIONS.length} drawn. You can review them when they are done.
            </span>
            <button
              className="btn btn--small"
              disabled={state.trainingSetPaths.length < (loraEnabled ? MIN_TRAINING_IMAGES : MIN_EMOTIONS)}
              onClick={() => stopDrawingSet(characterId)}
            >
              Stop here and review
            </button>
          </div>
          <SetReview state={state} editable={false} />
        </>
      )}

      {stage === 'set_review' && (
        <>
          {jobStatus}
          <SetReview key={characterId} state={state} editable />
        </>
      )}

      {stage === 'ready' && (
        <div className="card">
          <h3>{persona.displayName} is ready</h3>
          <p className="muted" style={{ marginBottom: 12 }}>
            {of('Her art')} is drawn from these reference images
            {loraEnabled && of(state.loraPath ? ', and from her trained LoRA' : '; her LoRA is waiting to be trained')}.
          </p>
          <div className="image-grid" style={{ marginBottom: 16 }}>
            {referenceImages(state).map((path) => (
              <div key={path} className="image-tile">
                <button className="image-tile__open" onClick={() => setPreview(path)}>
                  <img src={artSrc(path) ?? ''} alt="" draggable={false} />
                </button>
              </div>
            ))}
          </div>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => void reopenSet(characterId)}>
              {of(loraEnabled ? 'Change her training images' : 'Change her chat sprites')}
            </button>
            <StartOverButtons characterId={characterId} disabled={busy} confirm />
          </div>
          {jobStatus}
          <ChatSprite characterId={characterId} editable />
        </div>
      )}
      {preview && <ImagePreview path={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

/** Where the player approves or changes how a companion looks. */
export function StudioPanel() {
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const studioStates = useBoundStore((s) => s.studioStates);
  const setStudioCharacterId = useBoundStore((s) => s.setStudioCharacterId);
  const chosen = useBoundStore((s) => s.studioCharacterId);
  const lora = useBoundStore((s) => s.settings.loraEnabled);
  const trainingHasGpu = useBoundStore((s) => s.activeLoraTraining !== null && s.loraTrainingStatus !== null);

  // The built-in ones come with their art.
  const ids = Object.values(companions).map((c) => c.characterId).filter((id) => !hasBuiltInArt(id));
  const current = chosen && ids.includes(chosen) ? chosen : (ids.find((id) => needsReview(studioStates[id])) ?? ids[0] ?? '');
  const persona = usePersona(current);
  const state = studioStates[current];

  return (
    <div className="panel">
      <h2>Studio</h2>
      <div className="row" style={{ marginBottom: 20 }}>
        {ids.map((id) => {
          const stage = studioStates[id]?.stage;
          return (
            <button key={id} className={`btn ${id === current ? 'btn--primary' : ''}`} onClick={() => setStudioCharacterId(id)}>
              {resolvePersona(id, proceduralCharacters)?.displayName ?? id}
              <span style={{ opacity: 0.7 }}> · {stage ? stageLabel(stage, lora) : 'queued'}</span>
              {needsReview(studioStates[id]) && <span style={{ color: 'var(--gold)' }}> ●</span>}
            </button>
          );
        })}
      </div>
      {ids.length === 0 && (
        <p className="muted">
          This is where you decide how companions from the Random banner look. You have none yet. The built-in companions come
          with their art.
        </p>
      )}
      {trainingHasGpu && ids.length > 0 && (
        <p className="muted" style={{ marginBottom: 12 }}>
          LoRA training is using the GPU. Pause it to draw images now; otherwise they are drawn when it is done.
        </p>
      )}
      {persona && state && <CharacterStudio persona={persona} state={state} />}
    </div>
  );
}
