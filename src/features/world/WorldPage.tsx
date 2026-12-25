import { useCallback, useMemo, useRef, useState } from 'react';
import { Gauge, MessageCircle, Shuffle } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { builtInArt } from '../../data/companionArt';
import { artSrc } from '../../lib/artUrl';
import { resolvePersona } from '../../lib/personaResolver';
import { changeSettings } from '../../lib/settings';
import { BIOMES, biomeFor } from '../../lib/world/biomes';
import { generateWorld } from '../../lib/world/generate';
import { hashText } from '../../lib/world/random';
import { Scene3D } from '../scene3d/Scene3D';
import { use3d } from '../scene3d/use3d';
import type { WorldPerson, WorldSceneParams, WorldStatus } from './worldScene';
import './world.css';

/** How many times more plants the stress test draws. */
const STRESS = 3;

/**
 * The world of the active subject, to walk around in: its land from the
 * subject's seed, a place for each of its topics, and the companions at
 * them. The active companion walks with you.
 */
export function WorldPage() {
  const subject = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0]);
  const seeds = useBoundStore((s) => s.settings.world.seeds);
  const companions = useBoundStore((s) => s.companions);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const procedural = useBoundStore((s) => s.proceduralCharacters);
  const characterArt = useBoundStore((s) => s.characterArt);
  const quality = use3d();
  const [stress, setStress] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<WorldStatus | null>(null);

  const seed = subject ? (seeds[subject.id] ?? hashText(subject.id)) : 1;
  const biome = biomeFor(subject?.language ?? '', seed);
  const plan = useMemo(
    () => generateWorld({ seed, biome, names: subject?.topics ?? [], density: stress ? STRESS : 1 }),
    [seed, biome, subject?.topics, stress],
  );

  const spriteOf = useCallback(
    (characterId: string) => builtInArt(characterId)?.sprite ?? artSrc(characterArt[characterId]?.spriteImagePath),
    [characterArt],
  );
  const active = activeCompanionId ? companions[activeCompanionId] : undefined;
  const companion = useMemo(() => {
    const persona = active && resolvePersona(active.characterId, procedural);
    return persona ? { name: persona.displayName, sprite: spriteOf(active.characterId) } : null;
  }, [active, procedural, spriteOf]);
  // The others wait at the places, one each; the library is yours.
  const people = useMemo<WorldPerson[]>(() => {
    const others = Object.values(companions).filter((c) => c.instanceId !== activeCompanionId);
    return plan.regions.slice(1).flatMap((region, i) => {
      const instance = others[i];
      const persona = instance && resolvePersona(instance.characterId, procedural);
      return persona ? [{ id: instance.instanceId, name: persona.displayName, sprite: spriteOf(instance.characterId), x: region.spot.x, z: region.spot.z }] : [];
    });
  }, [companions, activeCompanionId, procedural, plan, spriteOf]);

  const talk = useCallback((instanceId: string) => {
    const { setActiveCompanion, setActiveTab } = useBoundStore.getState();
    setActiveCompanion(instanceId);
    setActiveTab('chat');
  }, []);
  // The scene keeps what it was made with; only these callbacks reach it later.
  const onStatus = useRef(setStatus).current;
  const params = useMemo<WorldSceneParams>(() => ({ plan, companion, people, onStatus, onTalk: talk }), [plan, companion, people, onStatus, talk]);

  const newWorld = () => {
    if (!subject) return;
    changeSettings({ world: { seeds: { ...seeds, [subject.id]: (seed * 1103515245 + 12345) >>> 0 } } });
  };

  if (!subject) return <p className="muted world-empty">Make a subject first: its world is made from it.</p>;
  if (!quality || failed) {
    return (
      <div className="world-empty card">
        <h3>The world needs 3D</h3>
        <p className="muted">
          Turn on 3D in Settings &gt; Appearance &gt; Summon effects, and turn off reduced motion. It also needs WebGL 2; on Linux with an NVIDIA card, start the app with
          WEBKIT_DISABLE_DMABUF_RENDERER=1 if the 3D scenes fall back to 2D.
        </p>
      </div>
    );
  }

  return (
    <div className="world-page">
      <Scene3D
        key={`${seed}:${stress}:${activeCompanionId ?? ''}:${people.length}`}
        quality={quality}
        load={() => import('./worldScene').then((m) => m.createWorldScene)}
        params={params}
        options={{ clearColor: BIOMES[biome].fog, fov: 55 }}
        onFail={() => setFailed(true)}
        style={{ pointerEvents: 'auto' }}
      />
      <header className="world-hud world-hud--top">
        <div>
          <strong>{subject.name}</strong>
          <span className="muted"> · {BIOMES[biome].label}</span>
          {status?.place && <div className="world-place">{status.place}</div>}
        </div>
        <div className="world-tools">
          <button className={`btn btn--small ${stress ? 'btn--active' : ''}`} aria-pressed={stress} onClick={() => setStress((s) => !s)} title={`${STRESS} times the plants, to see how much this computer draws`}>
            <Gauge size={13} /> Stress test
          </button>
          <button className="btn btn--small" onClick={newWorld} title="Another world for this subject: new land, same places">
            <Shuffle size={13} /> New world
          </button>
        </div>
      </header>
      {status && (
        <div className="world-hud world-stats" aria-label="Performance">
          <b>{status.fps} fps</b> · {status.tier} quality
          <br />
          {status.drawCalls} draws · {(status.triangles / 1000).toFixed(0)}k triangles · {status.instances.toLocaleString()} things
        </div>
      )}
      {status?.near && (
        <button className="world-hud world-talk btn" onClick={() => talk(status.near!.id)}>
          <MessageCircle size={15} /> Talk to {status.near.name} <kbd>E</kbd>
        </button>
      )}
      <footer className="world-hud world-hud--bottom muted">
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> walk · <kbd>Shift</kbd> run · drag to look around · wheel to zoom · <kbd>E</kbd> talk
      </footer>
      {!status && <div className="world-loading muted">Making the world…</div>}
    </div>
  );
}
