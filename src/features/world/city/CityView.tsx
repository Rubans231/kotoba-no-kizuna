import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Gauge, Map as MapIcon, Moon, Shuffle, Sparkles, Sun, Sunset, Volume2, VolumeX } from 'lucide-react';
import { useBoundStore } from '../../../store/useBoundStore';
import { changeSettings } from '../../../lib/settings';
import { signPhrase } from '../../../lib/world/city/encounters';
import { Streets as Pavements } from '../../../lib/world/city/people/paths';
import { findPlaces } from '../../../lib/world/city/people/places';
import { Town, newPlayer } from '../../../lib/world/city/people/town';
import { cityThings } from '../../../lib/world/city/people/things';
import { NO_TENDENCIES, fade } from '../../../lib/world/city/people/tendencies';
import { compilePlan, sceneForModel } from '../../../lib/world/city/people/director';
import { toggleWalk } from '../walking';
import { WalkButton } from '../WalkButton';
import { CitySolids } from '../../../lib/world/city/walk';
import { civicPlaces } from '../../../lib/world/city/civic';
import { canWrite } from '../../../lib/barScript';
import { askModel } from '../../../lib/harness/model';
import { parseModelJson } from '../../../lib/modelJson';
import { LANGUAGE_NAMES } from '../../../core/types/subject';
import { signWords } from '../../../lib/world/city/styles';
import { CitySound, useVoicesTitle } from './sound';
import type { Subject } from '../../../core/types/subject';
import type { QualityProfile } from '../../../lib/scene3d/quality';
import { generateCity } from '../../../lib/world/city/plan';
import { mapPlaces, nameStreets } from '../../../lib/world/city/names';
import type { MapPlace } from '../../../lib/world/city/names';
import { keepSpot, keptSpot } from '../../../lib/world/city/spot';
import { notify } from '../../../lib/notify';
import { STYLES, styleFor } from '../../../lib/world/city/styles';
import { Scene3D } from '../../scene3d/Scene3D';
import type { WorldPerson } from '../worldScene';
import type { CityAction, CitySceneParams, CityStatus } from './cityScene';
import { BigMap, MiniMap } from './CityMap';
import type { MapData } from './CityMap';
import { newExtras } from './extras';
import { usePhone } from './Phone';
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
  // The big map: to look about, or to choose where the cab goes.
  const [mapMode, setMapMode] = useState<'browse' | 'cab' | null>(null);
  const mapOpen = mapMode !== null;
  /** Where the player chose to go on the map: the beacon points there until they arrive. */
  const [destination, setDestination] = useState<MapPlace | null>(null);
  /** On the train or in a cab: the screen goes dark a moment. */
  const [journeying, setJourneying] = useState<{ label: string; dark: boolean } | null>(null);
  const [travel, setTravel] = useState<CitySceneParams['travel']>(null);
  const [status, setStatus] = useState<CityStatus | null>(null);

  const topics = subject.topics;
  const plan = useMemo(() => generateCity({ seed, style, names: topics, title: subject.name, density: stress ? STRESS : 1 }), [seed, style, topics, subject.name, stress]);
  const language = subject.language;
  // Its people: the same for the same city; made again with it.
  // What they remember of the player, and what the player tends to do here, as kept.
  const town = useMemo(() => {
    const pavements = new Pavements(plan);
    const words = signWords(plan.style, language);
    const places = findPlaces(plan, pavements, words, language);
    const things = cityThings(plan, places, words, new CitySolids(plan));
    const { world } = useBoundStore.getState().settings;
    const kept = world.people?.[subject.id];
    const memory = kept && kept.seed === plan.seed ? structuredClone(kept.known) : {};
    // Old deeds fade a little each visit.
    const tendencies = fade(structuredClone(world.tendencies?.[subject.id] ?? NO_TENDENCIES), 0.9);
    const made = new Town(plan, pavements, places, things, language, { density: plan.density, signPhrase: (word) => signPhrase(word, language), memory, tendencies });
    made.civic = civicPlaces(places, pavements, language);
    return made;
  }, [plan, language, subject.id]);
  // Where the player left off in this city, if they did: there again, without the flight in.
  const start = useMemo(() => {
    const solids = new CitySolids(plan);
    const free = (x: number, z: number) => {
      const moved = solids.move(x, z, 0, 0, 0.35);
      return Math.hypot(moved.x - x, moved.z - z) < 0.3;
    };
    const kept = keptSpot(useBoundStore.getState().settings.world.positions, subject.id, plan.seed, free);
    return kept ? { x: kept.x, z: kept.z, facing: kept.facing } : null;
  }, [plan, subject.id]);
  const player = useMemo(() => {
    const made = newPlayer(start?.x ?? plan.spawn.x, start?.z ?? plan.spawn.z);
    made.facing = start?.facing ?? Math.PI;
    return made;
  }, [town]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where they are is kept now and then, and when leaving.
  useEffect(() => {
    const keep = () => {
      const { world } = useBoundStore.getState().settings;
      const positions = keepSpot(world.positions, subject.id, { seed: plan.seed, x: player.x, z: player.z, facing: player.facing });
      if (positions !== world.positions) changeSettings({ world: { ...world, positions } });
    };
    const every = window.setInterval(keep, 15_000);
    return () => {
      window.clearInterval(every);
      keep();
    };
  }, [player, subject.id, plan.seed]);
  // Kept now and then, when something changed (and when leaving).
  useEffect(() => {
    const save = () => {
      if (!town.dirty) return;
      town.dirty = false;
      const { world } = useBoundStore.getState().settings;
      changeSettings({
        world: {
          ...world,
          people: { ...world.people, [subject.id]: { seed: plan.seed, known: structuredClone(town.memory) } },
          tendencies: { ...world.tendencies, [subject.id]: structuredClone(town.tendencies) },
        },
      });
    };
    const every = window.setInterval(save, 8000);
    return () => {
      window.clearInterval(every);
      save();
    };
  }, [town, subject.id, plan.seed]);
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
  const voicesTitle = useVoicesTitle(voices);
  const imagine = useBoundStore((s) => s.settings.world.imagine !== false);
  const people = useMemo<WorldPerson[]>(
    () => plan.districts.slice(1).flatMap((district, i) => (others[i] ? [{ ...others[i], ...district.spot }] : [])),
    [plan, others],
  );
  const onKey = useCallback((key: 'map' | 'hour' | 'walk') => {
    if (key === 'walk') toggleWalk();
    else if (key === 'map') setMapMode((mode) => (mode ? null : 'browse'));
    else setHourIndex((i) => (i + 1) % HOURS.length);
  }, []);
  const hour = HOURS[hourIndex];
  const walking = useBoundStore((s) => s.settings.world.walking ?? false);
  // --- The map's names, and what the map and the phone add to the scene. ---
  const civic = town.civic;
  const named = useMemo(() => nameStreets(plan.seed, language), [plan.seed, language]);
  const places = useMemo(() => mapPlaces(plan, town.streets, town.places, civic, language), [plan, town, civic, language]);
  const mapData = useMemo<MapData>(() => ({ plan, streets: named, places, companions: people.map((p) => ({ id: p.id, name: p.name, x: p.x, z: p.z })), language }), [plan, named, places, people, language]);
  const extras = useMemo(() => newExtras(), [town]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const high: Partial<Record<MapPlace['kind'], number>> = { centre: 8, landmark: 10, tower: 7 };
    extras.plates = places.filter((p) => p.famous).map((p) => ({ name: p.name, ...(p.kind === 'landmark' ? { x: p.x, z: p.z } : p.door), y: high[p.kind] ?? 4.5 }));
    extras.spots = civic.filter((c) => c.kind === 'station').map((c) => ({ id: `station:${c.id}`, label: `Take the train (${c.name.say})`, x: c.x, z: c.z, within: 5 }));
  }, [extras, places, civic]);
  const stations = useMemo(() => civic.filter((c) => c.kind === 'station'), [civic]);
  /** Off somewhere after a moment (`to` null: only the moment): a wait (the train coming), then dark, `label` shown. */
  const journey = useCallback((to: { x: number; z: number } | null, label: string, ms = 2400, wait = 0) => {
    if (wait) setJourneying({ label: 'The train is coming…', dark: false });
    window.setTimeout(() => {
      setJourneying({ label, dark: true });
      window.setTimeout(() => to && setTravel({ ...to }), ms / 2);
      window.setTimeout(() => setJourneying(null), ms);
    }, wait);
  }, []);
  const play = useCityPlay({ subject, plan, people, status, onTalk, town, player, sound, onTravel: (to) => setTravel({ ...to }), stations, onJourney: (to, label) => journey(to, label, 2600, 1800) });
  const phone = usePhone({ subject, town, player, sound, extras, places, status, onOpenMap: setMapMode, onJourney: journey, onDestination: setDestination });
  // Arrived where the map said: the beacon goes.
  useEffect(() => {
    if (!destination || !status || Math.hypot(status.x - destination.door.x, status.z - destination.door.z) > 9) return;
    notify({ id: 'city-arrived', kind: 'message', title: `You’re there: ${destination.name.say}`, text: destination.name.meaning !== destination.name.say ? destination.name.meaning : undefined });
    setDestination(null);
  }, [status, destination]);
  // E on a station, the cab, a café together: the train is the game's, the rest the phone's.
  const extraAction = useRef<(id: string) => void>(() => {});
  extraAction.current = (id) => (id.startsWith('station:') ? play.openTrain(id.slice('station:'.length)) : phone.onExtra(id));
  const playAction = play.onAction;
  const onAction = useCallback((action: CityAction) => (action.kind === 'extra' ? extraAction.current(action.id) : playAction(action)), [playAction]);
  // The language model may think of what happens next, now and then, when it's free.
  const busy = play.dialogOpen || phone.busy;
  const [imagined, setImagined] = useState<string | null>(null);
  useEffect(() => {
    if (!imagined) return;
    const t = window.setTimeout(() => setImagined(null), 7000);
    return () => window.clearTimeout(t);
  }, [imagined]);
  useEffect(() => {
    if (!imagine) return;
    let stopped = false;
    const think = async () => {
      if (stopped || busy || document.hidden) return;
      if (!canWrite()) {
        setImagined('Imagine needs the language model: start it in Settings > Engines.');
        return;
      }
      const recent = town.happenings.filter((h) => h.actor === 'player').slice(-5).map((h) => h.what);
      const { text, allowed } = sceneForModel(town, player, LANGUAGE_NAMES[language] ?? 'English', recent);
      if (!allowed.length) return;
      try {
        const reply = await askModel([{ role: 'system', content: text }, { role: 'user', content: 'What happens next? JSON only.' }], [], 400);
        if (stopped) return;
        const happens = compilePlan(town, parseModelJson(reply.content ?? ''), allowed, town.now);
        if (happens) {
          town.push(happens.id, happens.goals);
          setImagined(`Something’s happening nearby: ${happens.why}`);
        }
      } catch {
        // Nothing happens: the rules go on by themselves.
      }
    };
    // Soon after arriving, then every minute.
    const first = window.setTimeout(() => void think(), 20_000);
    const every = window.setInterval(() => void think(), 60_000);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [imagine, busy, town, player, language]);
  useEffect(() => {
    void invoke('play_ambience', { kind: hour.hour === 'night' ? 'night' : 'street', volume: 0.18 * (volume ?? 1) }).catch(() => {});
  }, [hour.hour, volume]);
  useEffect(() => () => void invoke('stop_ambience').catch(() => {}), []);
  // The beacon: where the map says, or else the quest.
  const beacon = destination?.door ?? play.target;
  const targetKey = beacon ? `${Math.round(beacon.x)},${Math.round(beacon.z)}` : '';
  const target = useMemo(() => beacon, [targetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const params = useMemo<CitySceneParams>(
    // No companion walks along by default: hanging out, asked from the phone, brings her (extras.ts).
    () => ({ plan, language: subject.language, topics, companion: null, people, hour: hour.hour, travel, target, boostUntil: play.boostUntil, town, player, sound, nameOf: play.nameOf, onTownEvent: play.onTownEvent, onStatus: setStatus, onAction, onKey, extras, start, walking }),
    [plan, subject.language, topics, people, hour.hour, travel, target, play.boostUntil, town, player, sound, play.nameOf, play.onTownEvent, onAction, onKey, extras, start, walking],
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
            title={voicesTitle}
          >
            {voices ? <Volume2 size={13} /> : <VolumeX size={13} />} Voices
          </button>
          <button
            className={`btn btn--small ${imagine ? 'btn--active' : ''}`}
            aria-pressed={imagine}
            onClick={() => {
              const { world } = useBoundStore.getState().settings;
              changeSettings({ world: { ...world, imagine: !imagine } });
            }}
            title={imagine ? 'The language model also thinks of what happens around you, now and then. Click for the rules only.' : 'What happens around you comes from the rules only. Click to let the language model think of things too.'}
          >
            <Sparkles size={13} /> Imagine
          </button>
          <button className={`btn btn--small ${mapOpen ? 'btn--active' : ''}`} onClick={() => onKey('map')} title="The map: find a place, set where to go, or go to a district at once (M)">
            <MapIcon size={13} /> Map
          </button>
          {phone.button}
          <WalkButton />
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
      {status && !mapOpen && <MiniMap data={mapData} status={status} quest={play.target} destination={destination} />}
      {mapMode && (
        <BigMap
          data={mapData}
          status={status}
          quest={play.target}
          destination={destination}
          onDestination={(place) => {
            setDestination(place);
            if (place) setMapMode(null);
          }}
          onTravel={(to) => setTravel({ ...to })}
          onCab={(place) => {
            phone.callCab(place);
            setMapMode(null);
          }}
          picking={mapMode === 'cab'}
          onClose={() => setMapMode(null)}
        />
      )}
      {play.tracker}
      {imagined && (
        <div className="world-hud city-imagined" role="status">
          <Sparkles size={12} /> {imagined}
        </div>
      )}
      {phone.hud}
      {status && status.health < 0.98 && (
        <div className="world-hud city-health" aria-label={`Health ${Math.round(status.health * 100)}%`}>
          <i style={{ width: `${Math.round(status.health * 100)}%` }} />
        </div>
      )}
      {status && !play.dialogOpen && (status.action || status.held || status.flash) && (
        <div className="world-hud world-talk city-prompt">
          {status.flash && <div className="city-prompt__flash">{status.flash}</div>}
          {status.action && (
            <div>
              <kbd>E</kbd> {status.action.label}
            </div>
          )}
          {status.more.length > 0 && (
            <div className="city-prompt__more">
              {status.more.map((o) => (
                <span key={o.key}>
                  <kbd>{o.key}</kbd> {o.label}
                </span>
              ))}
            </div>
          )}
          {status.held && (
            <div className="city-prompt__held">
              Holding {status.held.name} ·{' '}
              {status.held.offers.map((o) => (
                <span key={o.key}>
                  <kbd>{o.key}</kbd> {o.label}{' '}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {phone.together ?? play.panel}
      {phone.panel}
      {journeying && (
        <div className={`city-fade${journeying.dark ? '' : ' city-fade--waiting'}`} aria-live="polite">
          <div>{journeying.label}</div>
        </div>
      )}
      <footer className="world-hud world-hud--bottom">
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> {walking ? 'walk' : 'jog'} · <kbd>C</kbd> {walking ? 'jog' : 'walk'} · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> jump · drag to look · <kbd>M</kbd> map · <kbd>P</kbd> phone · <kbd>T</kbd> time · <kbd>E</kbd> do · <kbd>1</kbd>–<kbd>4</kbd> more · <kbd>V</kbd> wave · <kbd>R</kbd> punch
      </footer>
      {!status && <div className="world-loading city-loading">Building the city…</div>}
    </div>
  );
}
