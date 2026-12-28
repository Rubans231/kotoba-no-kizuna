import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { enterWorld } from '../../lib/drawingGate';
import { Building2, Gauge, MessageCircle, Shuffle, Trees } from 'lucide-react';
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
import { toggleWalk } from './walking';
import { WalkButton } from './WalkButton';
import { CityView } from './city/CityView';
import './world.css';

/** How many times more plants the stress test draws. */
const STRESS = 3;

/**
 * The world of the active subject, to walk around in: a city in the style of
 * the subject (city/), or the countryside, its land from the subject's seed.
 * Either has a place for each topic and the companions at them; the active
 * companion walks with you.
 */
export function WorldPage() {
  const subject = useBoundStore((s) => s.subjects.find((x) => x.id === s.activeSubjectId) ?? s.subjects[0]);
  const world = useBoundStore((s) => s.settings.world);
  const seeds = world.seeds;
  const inCity = world.land !== 'countryside';
  const companions = useBoundStore((s) => s.companions);
  const activeCompanionId = useBoundStore((s) => s.activeCompanionId);
  const procedural = useBoundStore((s) => s.proceduralCharacters);
  const characterArt = useBoundStore((s) => s.characterArt);
  const quality = use3d();
  // The graphics card is the world's meanwhile: ComfyUI is stopped until you leave.
  const playing = useBoundStore((s) => s.activeTab === 'world') && quality !== null;
  useEffect(() => (playing ? enterWorld() : undefined), [playing]);
  const walking = useBoundStore((s) => s.settings.world.walking ?? false);
  const [stress, setStress] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<WorldStatus | null>(null);

  const seed = subject ? (seeds[subject.id] ?? hashText(subject.id)) : 1;
  const biome = biomeFor(subject?.language ?? '', seed);
  const plan = useMemo(
    () => (inCity ? null : generateWorld({ seed, biome, names: subject?.topics ?? [], density: stress ? STRESS : 1 })),
    [inCity, seed, biome, subject?.topics, stress],
  );

  const spriteOf = useCallback(
    (characterId: string) => builtInArt(characterId)?.sprite ?? artSrc(characterArt[characterId]?.spriteImagePath),
    [characterArt],
  );
  const active = activeCompanionId ? companions[activeCompanionId] : undefined;
  const companion = useMemo(() => {
    const persona = active && resolvePersona(active.characterId, procedural);
    return persona ? { name: persona.displayName, characterId: active.characterId, sprite: spriteOf(active.characterId) } : null;
  }, [active, procedural, spriteOf]);
  // The others wait at the places, one each; the library is yours.
  const others = useMemo(
    () =>
      Object.values(companions).flatMap((instance) => {
        if (instance.instanceId === activeCompanionId) return [];
        const persona = resolvePersona(instance.characterId, procedural);
        return persona ? [{ id: instance.instanceId, name: persona.displayName, characterId: instance.characterId, sprite: spriteOf(instance.characterId) }] : [];
      }),
    [companions, activeCompanionId, procedural, spriteOf],
  );
  const people = useMemo<WorldPerson[]>(() => (plan?.regions.slice(1) ?? []).flatMap((region, i) => (others[i] ? [{ ...others[i], ...region.spot }] : [])), [plan, others]);

  const talk = useCallback((instanceId: string) => {
    const { setActiveCompanion, setActiveTab } = useBoundStore.getState();
    setActiveCompanion(instanceId);
    setActiveTab('chat');
  }, []);
  // The scene keeps what it was made with; only these callbacks reach it later.
  const onStatus = useRef(setStatus).current;
  const params = useMemo<WorldSceneParams | null>(() => plan && { plan, companion, people, walking, onWalk: toggleWalk, onStatus, onTalk: talk }, [plan, companion, people, walking, onStatus, talk]);

  const newWorld = () => {
    if (!subject) return;
    changeSettings({ world: { ...world, seeds: { ...seeds, [subject.id]: (Math.imul(seed, 1103515245) + 12345) >>> 0 } } });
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

  const landSwitch = (
    <button className="btn btn--small" onClick={() => changeSettings({ world: { ...world, land: inCity ? 'countryside' : 'city' } })} title="The city, or the countryside">
      {inCity ? <Trees size={13} /> : <Building2 size={13} />} {inCity ? 'Countryside' : 'City'}
    </button>
  );
  if (!params) {
    return (
      <CityView
        key={subject.id}
        subject={subject}
        seed={seed}
        quality={quality}
        companion={companion}
        companionKey={activeCompanionId ?? ''}
        others={others}
        onTalk={talk}
        onNewWorld={newWorld}
        onFail={() => setFailed(true)}
        landSwitch={landSwitch}
      />
    );
  }

  return (
    <div className="world-page">
      <Scene3D
        key={`${seed}:${biome}:${stress}:${subject.topics.join('|')}:${activeCompanionId ?? ''}:${people.length}`}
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
          {landSwitch}
          <WalkButton />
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
        <kbd>D</kbd> {walking ? 'walk' : 'jog'} · <kbd>C</kbd> {walking ? 'jog' : 'walk'} · <kbd>Shift</kbd> sprint · drag to look around · wheel to zoom · <kbd>E</kbd> talk
      </footer>
      {!status && <div className="world-loading muted">Making the world…</div>}
    </div>
  );
}
