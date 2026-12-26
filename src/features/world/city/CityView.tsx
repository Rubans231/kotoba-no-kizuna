import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Gauge, Map as MapIcon, Moon, Shuffle, Sun, Sunset, Volume2, VolumeX, X } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { signPhrase } from '../../../lib/world/city/encounters';
import { Streets as Pavements } from '../../../lib/world/city/people/paths';
import { findPlaces } from '../../../lib/world/city/people/places';
import { Town } from '../../../lib/world/city/people/town';
import type { PlayerState } from '../../../lib/world/city/people/town';
import { signWords } from '../../../lib/world/city/styles';
import { CitySound } from './sound';
import type { Subject } from '../../../core/types/subject';
import type { QualityProfile } from '../../../lib/scene3d/quality';
import { BLOCK, RIVER, SIZE, generateCity } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { STYLES, styleFor } from '../../../lib/world/city/styles';
import { Scene3D } from '../../scene3d/Scene3D';
import type { WorldPerson } from '../worldScene';
import type { CitySceneParams, CityStatus } from './cityScene';
import { useCityPlay } from './Play';
import './city.css';

type Hour = CitySceneParams['hour'];
const HOURS: { hour: Hour; label: string; Icon: typeof Sun }[] = [
  { hour: 'sunset', label: 'Sunset', Icon: Sunset },
  { hour: 'night', label: 'Night', Icon: Moon },
  { hour: 'day', label: 'Day', Icon: Sun },
];
/** How many times denser the stress test is. */
const STRESS = 2.5;

/** The city from above, without what moves. */
const Streets = memo(function Streets({ plan }: { plan: CityPlan }) {
  return (
    <>
      {plan.blocks.map((b) => (
        <rect key={`${b.x},${b.z}`} x={b.x - BLOCK / 2} y={b.z - BLOCK / 2} width={BLOCK} height={BLOCK} rx={4} className={b.park ? 'city-map__park' : 'city-map__block'} />
      ))}
      <rect x={-SIZE / 2} y={RIVER.from} width={SIZE} height={RIVER.to - RIVER.from} className="city-map__river" />
      {plan.districts.map((d) => (
        <circle key={`${d.x},${d.z}`} cx={d.x} cy={d.z} r={13} fill={d.accent} />
      ))}
    </>
  );
});

function CityMap({ plan, status, target }: { plan: CityPlan; status: CityStatus | null; target: { x: number; z: number } | null }) {
  return (
    <svg viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`} aria-hidden>
      <Streets plan={plan} />
      {/* Where the quest leads. */}
      {target && <rect x={target.x - 11} y={target.z - 11} width={22} height={22} transform={`rotate(45 ${target.x} ${target.z})`} className="city-map__goal" />}
      {status && (
        <g transform={`translate(${status.x} ${status.z}) rotate(${(-status.looking * 180) / Math.PI})`}>
          <path d="M0 22 L12 -12 L0 -5 L-12 -12 Z" className="city-map__you" />
        </g>
      )}
    </svg>
  );
}

interface CityViewProps {
  subject: Subject;
  seed: number;
  quality: QualityProfile;
  companion: CitySceneParams['companion'];
  companionKey: string;
  /** The others the player has, to wait in the districts. */
  others: Omit<WorldPerson, 'x' | 'z'>[];
  onTalk: (instanceId: string) => void;
  onNewWorld: () => void;
  onFail: () => void;
  /** The switch between city and countryside. */
  landSwitch: ReactNode;
}

/** The subject's city: the scene, and what is written over it. */
export function CityView({ subject, seed, quality, companion, companionKey, others, onTalk, onNewWorld, onFail, landSwitch }: CityViewProps) {
  const style = styleFor(subject);
  const [stress, setStress] = useState(false);
  const [hourIndex, setHourIndex] = useState(0);
  const [mapOpen, setMapOpen] = useState(false);
  const [travel, setTravel] = useState<CitySceneParams['travel']>(null);
  const [status, setStatus] = useState<CityStatus | null>(null);

  const topics = subject.topics;
  const plan = useMemo(() => generateCity({ seed, style, names: topics, title: subject.name, density: stress ? STRESS : 1 }), [seed, style, topics, subject.name, stress]);
  const language = subject.language;
  // Its people: the same for the same city; made again with it.
  const town = useMemo(() => {
    const pavements = new Pavements(plan);
    const places = findPlaces(plan, pavements, signWords(plan.style, language), language);
    return new Town(plan, pavements, places, language, { density: plan.density, signPhrase: (word) => signPhrase(word, language) });
  }, [plan, language]);
  const player = useMemo<PlayerState>(() => ({ x: plan.spawn.x, z: plan.spawn.z, facing: 0, carrying: null }), [town]); // eslint-disable-line react-hooks/exhaustive-deps
  // Their voices and steps, and the street behind them: while the page is open.
  const [sound, setSound] = useState<CitySound | null>(null);
  useEffect(() => {
    const made = new CitySound();
    setSound(made);
    return () => made.dispose();
  }, []);
  const volume = useBoundStore((s) => s.settings.voice.volume);
  useEffect(() => sound?.setVolume(volume ?? 1), [sound, volume]);
  const voices = useBoundStore((s) => s.settings.world.voices !== false);
  const people = useMemo<WorldPerson[]>(
    () => plan.districts.slice(1).flatMap((district, i) => (others[i] ? [{ ...others[i], ...district.spot }] : [])),
    [plan, others],
  );
  const onKey = useCallback((key: 'map' | 'hour') => {
    if (key === 'map') setMapOpen((open) => !open);
    else setHourIndex((i) => (i + 1) % HOURS.length);
  }, []);
  const hour = HOURS[hourIndex];
  const play = useCityPlay({ subject, plan, people, status, onTalk, town, player, sound });
  useEffect(() => {
    void invoke('play_ambience', { kind: hour.hour === 'night' ? 'night' : 'street', volume: 0.18 * (volume ?? 1) }).catch(() => {});
  }, [hour.hour, volume]);
  useEffect(() => () => void invoke('stop_ambience').catch(() => {}), []);
  const targetKey = play.target ? `${Math.round(play.target.x)},${Math.round(play.target.z)}` : '';
  const target = useMemo(() => play.target, [targetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const params = useMemo<CitySceneParams>(
    () => ({ plan, language: subject.language, topics, companion, people, hour: hour.hour, travel, target, boostUntil: play.boostUntil, town, player, sound, nameOf: play.nameOf, onTownEvent: play.onTownEvent, onStatus: setStatus, onAction: play.onAction, onKey }),
    [plan, subject.language, topics, companion, people, hour.hour, travel, target, play.boostUntil, town, player, sound, play.nameOf, play.onTownEvent, play.onAction, onKey],
  );
  // The scene is made once: it is made again when what it was made from changes.
  const madeFrom = JSON.stringify([subject.id, subject.name, topics, seed, style, stress, companionKey, companion?.sprite, people.map((p) => [p.id, p.sprite])]);

  return (
    <div className="world-page">
      <Scene3D
        key={madeFrom}
        quality={quality}
        load={() => import('./cityScene').then((m) => m.createCityScene)}
        params={params}
        options={{ clearColor: '#1b2233', fov: 55 }}
        onFail={onFail}
        style={{ pointerEvents: 'auto' }}
      />
      <header className="world-hud world-hud--top city-top">
        <div>
          <strong>{subject.name}</strong>
          <span className="city-style"> · {STYLES[style].label}</span>
          {status?.place && <div className="world-place">{status.place}</div>}
        </div>
        <div className="world-tools city-tools">
          {landSwitch}
          <button className="btn btn--small" onClick={() => onKey('hour')} title="Day, sunset or night (T)">
            <hour.Icon size={13} /> {hour.label}
          </button>
          <button
            className={`btn btn--small ${voices ? 'btn--active' : ''}`}
            aria-pressed={voices}
            onClick={() => {
              const { world } = useBoundStore.getState().settings;
              changeSettings({ world: { ...world, voices: !voices } });
            }}
            title={voices ? 'People speak aloud (needs the voice model). Click for their words only.' : 'People’s words only. Click to hear them speak.'}
          >
            {voices ? <Volume2 size={13} /> : <VolumeX size={13} />} Voices
          </button>
          <button className="btn btn--small" onClick={() => onKey('map')} title="The map, to go to a district at once (M)">
            <MapIcon size={13} /> Map
          </button>
          <button className={`btn btn--small ${stress ? 'btn--active' : ''}`} aria-pressed={stress} onClick={() => setStress((s) => !s)} title="A far busier city, to see how much this computer draws">
            <Gauge size={13} /> Stress test
          </button>
          <button className="btn btn--small" onClick={onNewWorld} title="Another city for this subject: new streets, the same districts">
            <Shuffle size={13} /> New world
          </button>
        </div>
      </header>

      {status && (
        <div className="world-hud world-stats" aria-label="Performance">
          <b>{status.fps} fps</b> · {status.tier} quality
          <br />
          {status.drawCalls} draws · {(status.triangles / 1e6).toFixed(1)}M triangles
        </div>
      )}
      {status && !mapOpen && (
        <div className="world-hud city-minimap" aria-hidden>
          <CityMap plan={plan} status={status} target={target} />
        </div>
      )}
      {mapOpen && (
        <div className="city-bigmap" role="dialog" aria-label="Map">
          <div className="city-bigmap__map">
            <CityMap plan={plan} status={status} target={target} />
          </div>
          <div className="city-bigmap__list">
            <strong>Go to</strong>
            {plan.districts.map((district) => (
              <button
                key={`${district.x},${district.z}`}
                className="btn btn--small"
                onClick={() => {
                  setTravel({ ...district.arrive });
                  setMapOpen(false);
                }}
              >
                <i style={{ background: district.accent }} /> {district.name}
              </button>
            ))}
            <button className="btn btn--small btn--ghost" onClick={() => setMapOpen(false)}>
              <X size={13} /> Close
            </button>
          </div>
        </div>
      )}
      {play.tracker}
      {status?.action && !play.dialogOpen && (
        <div className="world-hud world-talk city-prompt">
          <kbd>E</kbd> {status.action.label}
        </div>
      )}
      {play.panel}
      <footer className="world-hud world-hud--bottom">
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> walk · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump · drag to look · <kbd>M</kbd> map · <kbd>T</kbd> time · <kbd>E</kbd> talk, use, read, sit
      </footer>
      {!status && <div className="world-loading city-loading">Building the city…</div>}
    </div>
  );
}
