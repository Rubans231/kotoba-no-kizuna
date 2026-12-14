import { useMemo, useState } from 'react';
import { COMPANIONS } from '../../../data/companions';
import { hasBuiltInArt } from '../../../data/companionArt';
import { useBoundStore } from '../../../store/useBoundStore';
import { artSrc } from '../../../lib/artUrl';
import { resolvePersona } from '../../../lib/personaResolver';
import { openStudio } from '../../../lib/studioActions';
import { lookOf } from '../../../lib/studioState';
import type { CharacterArt } from '../../../core/types/characterArt';
import type { CharacterImage, CharacterImageKind } from '../../../core/types/characterImage';
import type { CompanionPersona } from '../../../core/types/companion';
import type { StudioState } from '../../../core/types/studio';
import '../../../panels.css';
import '../../studio/components/studio.css';

const KINDS: { kind: CharacterImageKind; title: string }[] = [
  { kind: 'design', title: 'Designs' },
  { kind: 'view', title: 'Front and back' },
  { kind: 'training', title: 'Training images' },
  { kind: 'splash', title: 'Splash art' },
  { kind: 'sprite', title: 'Chat sprites' },
  { kind: 'scene', title: 'Chat scenes' },
  { kind: 'lora_test', title: 'LoRA tests' },
];

function pathsInUse(state: StudioState | undefined, art: CharacterArt | undefined): Set<string | null | undefined> {
  return new Set([
    state?.baseImagePath,
    ...(state?.viewProfilePaths ?? []),
    ...(state?.trainingSetPaths.map((image) => image.path) ?? []),
    art?.splashImagePath,
    art?.spriteImagePath,
    art?.chatBackgroundImagePath,
  ]);
}

function Profile({ persona, state, owned }: { persona: CompanionPersona; state: StudioState | undefined; owned: boolean }) {
  const look = lookOf(persona, state);
  const facts: [string, string][] = [
    ['Teaches', persona.specialty],
    ['Personality', persona.personality],
    ['Teaching style', persona.teachingPhilosophy],
    ['Way of speaking', persona.speechStyle],
    ['Looks', look.prompt],
    ['Tags', look.tags],
    ['Scene', persona.backgroundScenePrompt],
  ];
  if (state?.loraPath) facts.push(['LoRA', `${state.loraPath} (trigger word: ${state.triggerWord})`]);

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>
          {persona.displayName} <span style={{ color: 'var(--gold)' }}>{'★'.repeat(persona.rarity)}</span>
          {!owned && <span className="muted"> · no longer with you</span>}
        </h3>
        {owned && state && !hasBuiltInArt(persona.characterId) && (
          <button className="btn btn--small" onClick={() => openStudio(persona.characterId)}>
            Open in Studio
          </button>
        )}
      </div>
      <dl className="archive-facts">
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

/** Everything ever made for every character, including what was replaced, rejected or discarded. */
export function ArchivePanel() {
  const companions = useBoundStore((s) => s.companions);
  const proceduralCharacters = useBoundStore((s) => s.proceduralCharacters);
  const images = useBoundStore((s) => s.characterImages);
  const studioStates = useBoundStore((s) => s.studioStates);
  const characterArt = useBoundStore((s) => s.characterArt);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState<CharacterImage | null>(null);

  const owned = useMemo(() => new Set(Object.values(companions).map((c) => c.characterId)), [companions]);
  const ids = useMemo(() => {
    const known = new Set([...owned, ...images.map((image) => image.characterId), ...Object.keys(proceduralCharacters)]);
    return [...known].filter((id) => COMPANIONS[id] ?? proceduralCharacters[id]);
  }, [owned, images, proceduralCharacters]);

  const current = chosen && ids.includes(chosen) ? chosen : ids[0];
  const persona = current ? resolvePersona(current, proceduralCharacters) : undefined;
  if (!current || !persona) return <div className="panel muted">Nobody here yet.</div>;

  const state = studioStates[current];
  const inUse = pathsInUse(state, characterArt[current]);
  const hers = images.filter((image) => image.characterId === current).reverse();

  return (
    <div className="panel">
      <h2>Character archive</h2>
      <div className="row" style={{ marginBottom: 16 }}>
        {ids.map((id) => (
          <button
            key={id}
            className={`btn ${id === current ? 'btn--primary' : ''}`}
            style={owned.has(id) ? undefined : { opacity: 0.6 }}
            onClick={() => setChosen(id)}
          >
            {resolvePersona(id, proceduralCharacters)?.displayName ?? id}
          </button>
        ))}
      </div>

      <Profile persona={persona} state={state} owned={owned.has(current)} />

      {hers.length === 0 && <p className="muted">No images yet.</p>}
      {KINDS.map(({ kind, title }) => {
        const ofKind = hers.filter((image) => image.kind === kind);
        if (ofKind.length === 0) return null;
        return (
          <section key={kind}>
            <h3>
              {title} ({ofKind.length})
            </h3>
            <div className="image-grid">
              {ofKind.map((image) => (
                <div key={image.path} className={`image-tile ${inUse.has(image.path) ? 'image-tile--in-use' : ''}`}>
                  <button className="image-tile__open" onClick={() => setOpen(image)}>
                    <img src={artSrc(image.path) ?? ''} alt="" loading="lazy" draggable={false} />
                  </button>
                  {inUse.has(image.path) && <div className="image-tile__note">In use</div>}
                </div>
              ))}
            </div>
          </section>
        );
      })}

      {open && (
        <div className="modal" onClick={() => setOpen(null)}>
          <div className="modal__body archive-viewer" onClick={(e) => e.stopPropagation()}>
            <img src={artSrc(open.path) ?? ''} alt="" />
            {open.prompt && <p className="muted">{open.prompt}</p>}
            <p className="muted" style={{ userSelect: 'text' }}>
              {open.path}
            </p>
            <button className="btn btn--small" onClick={() => setOpen(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
