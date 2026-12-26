import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Building2, Bus, CarTaxiFront, Coffee, CupSoda, Hospital, Landmark, LocateFixed, MapPin, Minus, Navigation, Plus, Search, ShoppingBag, Siren, Store, TrainFront, Trees, UtensilsCrossed, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Phrase } from '../../../lib/world/city/encounters';
import { KIND_LABEL, searchPlaces, streetAt } from '../../../lib/world/city/names';
import type { MapKind, MapPlace, Street } from '../../../lib/world/city/names';
import { BLOCK, RAIL, RIVER, SIZE, STREETS } from '../../../lib/world/city/plan';
import type { CityPlan } from '../../../lib/world/city/plan';
import { DECK } from '../../../lib/world/city/walk';
import type { CityStatus } from './cityScene';
import './map.css';

/**
 * The city's map, like a phone's: the big map (M) to zoom (the wheel) and
 * drag about, with the buildings, parks, the river and its bridges, the
 * railway, every street's name, icons for what is where, and the famous
 * buildings named; a place clicked shows its name (in the language, its
 * reading and meaning) and can be made the destination, which the beacon in
 * the street then points to. A search finds places by name, in English or
 * in the language. The minimap turns with the view, with what is near and
 * the streets' names.
 */

export interface MapCompanion {
  id: string;
  name: string;
  x: number;
  z: number;
}

export interface MapData {
  plan: CityPlan;
  streets: Street[];
  places: MapPlace[];
  companions: MapCompanion[];
  language: string;
}

const ICONS: Record<MapKind, LucideIcon> = {
  centre: Building2,
  landmark: Landmark,
  tower: Building2,
  hospital: Hospital,
  police: Siren,
  station: TrainFront,
  cafe: Coffee,
  shop: ShoppingBag,
  food: UtensilsCrossed,
  park: Trees,
  stop: Bus,
  vending: CupSoda,
  kiosk: Store,
  district: MapPin,
};

/** At how many pixels a metre each kind shows up on the big map (famous ones always). */
const SHOWN_FROM: Partial<Record<MapKind, number>> = { cafe: 0.75, food: 0.75, shop: 0.9, park: 0.5, stop: 0.9, kiosk: 1.1, vending: 1.9, district: 99 };

/** The city from above, without what moves: the same for the big map and the minimap. */
export const Ground = memo(function Ground({ plan, famous }: { plan: CityPlan; famous: Set<CityPlan['buildings'][number]> }) {
  const half = SIZE / 2;
  const railHalf = RAIL.half;
  return (
    <g className="city-map__ground">
      <rect x={-half - 200} y={-half - 200} width={SIZE + 400} height={SIZE + 400} className="city-map__outside" />
      <rect x={-half} y={-half} width={SIZE} height={SIZE} className="city-map__road" />
      {plan.blocks.map((b) => (
        <rect key={`${b.x},${b.z}`} x={b.x - BLOCK / 2} y={b.z - BLOCK / 2} width={BLOCK} height={BLOCK} rx={3} className={b.park ? 'city-map__park' : 'city-map__block'} />
      ))}
      <rect x={-half - 200} y={RIVER.from} width={SIZE + 400} height={RIVER.to - RIVER.from} className="city-map__river" />
      {STREETS.map((x) => (
        <rect key={x} x={x - DECK} y={RIVER.from - 1} width={DECK * 2} height={RIVER.to - RIVER.from + 2} className="city-map__bridge" />
      ))}
      {plan.buildings.map((b, i) => (
        <rect
          key={i}
          x={b.x - b.w / 2}
          y={b.z - b.d / 2}
          width={b.w}
          height={b.d}
          rx={b.body === 'body_round' ? Math.min(b.w, b.d) / 2 : 1}
          className={famous.has(b) ? 'city-map__building city-map__building--famous' : 'city-map__building'}
          style={{ fillOpacity: Math.min(1, 0.45 + b.h / 250) }}
        />
      ))}
      <rect x={-railHalf} y={-railHalf} width={railHalf * 2} height={railHalf * 2} rx={RAIL.corner} className="city-map__rail" />
      <rect x={-railHalf} y={-railHalf} width={railHalf * 2} height={railHalf * 2} rx={RAIL.corner} className="city-map__rail-ties" />
    </g>
  );
});

/** An icon on the map, as big on the screen whatever the zoom (`px`: pixels a metre). */
function Pin({ place, px, selected, label, onPick, turn = 0 }: { place: MapPlace; px: number; selected: boolean; label: boolean; onPick?: (p: MapPlace) => void; turn?: number }) {
  const Icon = ICONS[place.kind];
  return (
    <g
      transform={`translate(${place.x} ${place.z}) rotate(${turn}) scale(${1 / px})`}
      className={`city-pin city-pin--${place.kind}${place.famous ? ' city-pin--famous' : ''}${selected ? ' city-pin--selected' : ''}`}
      onClick={
        onPick
          ? (event) => {
              event.stopPropagation();
              onPick(place);
            }
          : undefined
      }
    >
      <title>{`${place.name.say}${place.name.meaning !== place.name.say ? ` · ${place.name.meaning}` : ''}`}</title>
      <circle r={place.famous ? 11 : 8.5} />
      <Icon x={place.famous ? -7 : -5.5} y={place.famous ? -7 : -5.5} size={place.famous ? 14 : 11} strokeWidth={2.2} />
      {label && (
        <text y={place.famous ? 24 : 20} className="city-pin__label">
          {place.name.say}
        </text>
      )}
    </g>
  );
}

/** You, an arrow the way you look: `rotate` turns it from pointing up. */
function You({ status, px, rotate }: { status: CityStatus; px: number; rotate: number }) {
  return (
    <g transform={`translate(${status.x} ${status.z}) rotate(${rotate}) scale(${1 / px})`}>
      <circle r={16} className="city-map__you-halo" />
      <path d="M0 -12 L8 8 L0 3 L-8 8 Z" className="city-map__you" />
    </g>
  );
}

function Goal({ at, px, kind, turn = 0 }: { at: { x: number; z: number }; px: number; kind: 'quest' | 'destination'; turn?: number }) {
  return (
    <g transform={`translate(${at.x} ${at.z}) rotate(${turn}) scale(${1 / px})`} className={`city-map__goal city-map__goal--${kind}`}>
      {kind === 'quest' ? <rect x={-7} y={-7} width={14} height={14} transform="rotate(45)" /> : <path d="M0 0 C-3 -6 -9 -9 -9 -15 A9 9 0 1 1 9 -15 C9 -9 3 -6 0 0 Z" />}
      {kind === 'destination' && <circle cy={-15} r={3.5} className="city-map__goal-dot" />}
    </g>
  );
}

/** The names of the streets, along them, between every other crossing: upright whichever way the map turns. */
function StreetNames({ streets, px, near, turn = 0 }: { streets: Street[]; px: number; near?: { x: number; z: number; r: number }; turn?: number }) {
  const out: ReactNode[] = [];
  for (const street of streets) {
    if (near && Math.abs(street.at - (street.alongZ ? near.x : near.z)) > near.r) continue;
    const spots = near ? [(street.alongZ ? near.z : near.x) + near.r * 0.45] : STREETS.slice(0, -1).map((s, k) => (s + STREETS[k + 1]) / 2).filter((_, k) => px > 1.6 || k % 2 === (street.alongZ ? 1 : 0));
    for (const along of spots) {
      const [x, z] = street.alongZ ? [street.at, along] : [along, street.at];
      // Inside the river: no street.
      if (street.alongZ === false && z > RIVER.from && z < RIVER.to) continue;
      let angle = (street.alongZ ? 90 : 0) + turn;
      angle = ((angle % 360) + 360) % 360;
      if (angle > 90 && angle <= 270) angle -= 180;
      out.push(
        <text key={`${street.alongZ}-${street.at}-${along}`} transform={`translate(${x} ${z}) rotate(${angle - turn}) scale(${1 / px})`} className="city-map__street">
          {street.name.say}
        </text>,
      );
    }
  }
  return <g>{out}</g>;
}

/** A name: in the language, how it's read, what it means. */
export function Said({ phrase, language, big }: { phrase: Phrase; language: string; big?: boolean }) {
  return (
    <span className={`city-said${big ? ' city-said--big' : ''}`}>
      <span className="city-said__say" lang={language || undefined}>
        {phrase.say}
      </span>
      {phrase.reading && phrase.reading !== phrase.say && <span className="city-said__reading">{phrase.reading}</span>}
      {phrase.meaning && phrase.meaning !== phrase.say && <span className="city-said__meaning">{phrase.meaning}</span>}
    </span>
  );
}

interface BigMapProps {
  data: MapData;
  status: CityStatus | null;
  quest: { x: number; z: number } | null;
  destination: MapPlace | null;
  onDestination: (place: MapPlace | null) => void;
  /** Off to a district at once. */
  onTravel: (to: { x: number; z: number }) => void;
  /** A cab there (from the phone). */
  onCab?: (place: MapPlace) => void;
  onClose: () => void;
  /** Picking for the cab: the card's button says so. */
  picking?: boolean;
}

export function BigMap({ data, status, quest, destination, onDestination, onTravel, onCab, onClose, picking }: BigMapProps) {
  const { plan, places, streets, companions, language } = data;
  const box = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState(480);
  const [view, setView] = useState(() => ({ x: status?.x ?? 0, z: status?.z ?? 0, half: 170 }));
  const [selected, setSelected] = useState<MapPlace | null>(destination);
  const [query, setQuery] = useState('');
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSize(Math.max(200, Math.min(el.clientWidth, el.clientHeight))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const px = size / (view.half * 2);
  const famous = useMemo(() => new Set(places.flatMap((p) => (p.famous && p.building ? [p.building] : []))), [places]);
  const found = useMemo(() => searchPlaces(places, query), [places, query]);
  const clampView = (v: { x: number; z: number; half: number }) => {
    const half = Math.max(35, Math.min(SIZE * 0.62, v.half));
    const lim = SIZE / 2;
    return { x: Math.max(-lim, Math.min(lim, v.x)), z: Math.max(-lim, Math.min(lim, v.z)), half };
  };
  const zoom = (factor: number, at?: { x: number; z: number }) =>
    setView((v) => {
      const half = Math.max(35, Math.min(SIZE * 0.62, v.half * factor));
      const k = half / v.half;
      const c = at ?? v;
      return clampView({ x: c.x + (v.x - c.x) * k, z: c.z + (v.z - c.z) * k, half });
    });
  // The wheel zooms about the pointer; the page mustn't scroll.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      setView((v) => {
        const scale = (v.half * 2) / Math.min(rect.width, rect.height);
        const at = { x: v.x + (event.clientX - rect.left - rect.width / 2) * scale, z: v.z + (event.clientY - rect.top - rect.height / 2) * scale };
        const half = Math.max(35, Math.min(SIZE * 0.62, v.half * (event.deltaY > 0 ? 1.18 : 1 / 1.18)));
        const k = half / v.half;
        return clampView({ x: at.x + (v.x - at.x) * k, z: at.z + (v.z - at.z) * k, half });
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const onDown = (event: ReactPointerEvent) => {
    drag.current = { x: event.clientX, y: event.clientY, moved: 0 };
  };
  const onMove = (event: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || event.buttons === 0) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    d.moved += Math.abs(dx) + Math.abs(dy);
    d.x = event.clientX;
    d.y = event.clientY;
    setView((v) => clampView({ ...v, x: v.x - dx / px, z: v.z - dy / px }));
  };
  const onUp = () => {
    window.setTimeout(() => (drag.current = null), 0);
  };
  const pick = (place: MapPlace) => {
    if ((drag.current?.moved ?? 0) > 5) return;
    setSelected(place);
  };
  const focus = (place: MapPlace) => {
    setSelected(place);
    setView((v) => clampView({ x: place.x, z: place.z, half: Math.min(v.half, 110) }));
  };
  // Escape: the card first, then the map.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (selected) setSelected(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, onClose]);

  const visible = places.filter((p) => {
    if (p === selected) return true;
    if (!p.famous && px < (SHOWN_FROM[p.kind] ?? 1)) return false;
    return Math.abs(p.x - view.x) < view.half * 1.1 && Math.abs(p.z - view.z) < view.half * 1.1;
  });
  const far = selected && status ? Math.round(Math.hypot(selected.door.x - status.x, selected.door.z - status.z)) : null;
  const here = status ? streetAt(streets, status.x, status.z) : null;

  return (
    <div className="city-bigmap" role="dialog" aria-label="Map">
      <div
        className="city-bigmap__map"
        ref={box}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => (drag.current = null)}
        onClick={() => (drag.current?.moved ?? 0) <= 5 && setSelected(null)}
      >
        <svg viewBox={`${view.x - view.half} ${view.z - view.half} ${view.half * 2} ${view.half * 2}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
          <Ground plan={plan} famous={famous} />
          {px > 0.55 && <StreetNames streets={streets} px={px} />}
          {visible.map((p) => (
            <Pin key={p.id} place={p} px={px} selected={p === selected} label={p === selected || (p.famous && (px > 0.6 || p.kind === 'centre' || p.kind === 'station')) || (px > 2.4 && p.kind !== 'vending')} onPick={pick} />
          ))}
          {companions.map((c) => (
            <g key={c.id} transform={`translate(${c.x} ${c.z}) scale(${1 / px})`} className="city-map__companion">
              <title>{c.name}</title>
              <circle r={10} />
              <text y={4}>{c.name.slice(0, 1)}</text>
              {px > 0.6 && (
                <text y={23} className="city-pin__label">
                  {c.name}
                </text>
              )}
            </g>
          ))}
          {quest && <Goal at={quest} px={px} kind="quest" />}
          {destination && <Goal at={destination.door} px={px} kind="destination" />}
          {status && <You status={status} px={px} rotate={180 - (status.looking * 180) / Math.PI} />}
        </svg>
        <div className="city-bigmap__zoom">
          <button className="btn btn--small" aria-label="Zoom in" onClick={(e) => (e.stopPropagation(), zoom(1 / 1.5))}>
            <Plus size={14} />
          </button>
          <button className="btn btn--small" aria-label="Zoom out" onClick={(e) => (e.stopPropagation(), zoom(1.5))}>
            <Minus size={14} />
          </button>
          <button className="btn btn--small" aria-label="Where I am" title="Where I am" onClick={(e) => (e.stopPropagation(), status && setView((v) => clampView({ ...v, x: status.x, z: status.z })))}>
            <LocateFixed size={14} />
          </button>
        </div>
        {here && (
          <div className="city-bigmap__here">
            You are on <Said phrase={here.name} language={language} />
          </div>
        )}
        {selected && (
          <div className="city-bigmap__card" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <button className="city-dialog__close" aria-label="Close" onClick={() => setSelected(null)}>
              <X size={14} />
            </button>
            <div className="muted city-bigmap__kind">
              {KIND_LABEL[selected.kind]}
              {far !== null && ` · ${far} m`}
            </div>
            <Said phrase={selected.name} language={language} big />
            <div className="city-bigmap__actions">
              {destination?.id === selected.id ? (
                <button className="btn btn--small" onClick={() => onDestination(null)}>
                  <X size={13} /> Clear the destination
                </button>
              ) : (
                !picking && (
                  <button className="btn btn--small btn--primary" onClick={() => onDestination(selected)}>
                    <Navigation size={13} /> Set as destination
                  </button>
                )
              )}
              {onCab && (
                <button className={`btn btn--small ${picking ? 'btn--primary' : ''}`} onClick={() => onCab(selected)}>
                  <CarTaxiFront size={13} /> {picking ? 'Take a cab here' : 'Call a cab'}
                </button>
              )}
              {selected.kind === 'district' && !picking && (
                <button
                  className="btn btn--small"
                  onClick={() => {
                    onTravel(selected.door);
                    onClose();
                  }}
                >
                  Go there now
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="city-bigmap__list">
        <label className="city-bigmap__search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: a café, 駅, the hospital…" aria-label="Search the map" autoFocus />
        </label>
        {query.trim() ? (
          <div className="city-bigmap__results">
            {found.length === 0 && <p className="muted">Nothing called that.</p>}
            {found.map((p) => {
              const Icon = ICONS[p.kind];
              return (
                <button key={p.id} className="btn btn--small city-bigmap__result" onClick={() => focus(p)}>
                  <Icon size={14} />
                  <Said phrase={p.name} language={language} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="city-bigmap__results">
            <strong>Famous places</strong>
            {places
              .filter((p) => p.famous)
              .map((p) => {
                const Icon = ICONS[p.kind];
                return (
                  <button key={p.id} className="btn btn--small city-bigmap__result" onClick={() => focus(p)}>
                    <Icon size={14} />
                    <Said phrase={p.name} language={language} />
                  </button>
                );
              })}
            {!picking && (
              <>
                <strong>Go to</strong>
                {plan.districts.map((district) => (
                  <button
                    key={`${district.x},${district.z}`}
                    className="btn btn--small"
                    onClick={() => {
                      onTravel({ ...district.arrive });
                      onClose();
                    }}
                  >
                    <i style={{ background: district.accent }} /> {district.name}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        <button className="btn btn--small btn--ghost" onClick={onClose}>
          <X size={13} /> Close
        </button>
      </div>
    </div>
  );
}

const MINI_R = 80;

/** The minimap: turns with the view (where you look is up), with what is near and the streets' names. */
export function MiniMap({ data, status, quest, destination }: { data: MapData; status: CityStatus; quest: { x: number; z: number } | null; destination: MapPlace | null }) {
  const { plan, places, streets, companions, language } = data;
  const famous = useMemo(() => new Set(places.flatMap((p) => (p.famous && p.building ? [p.building] : []))), [places]);
  const px = 176 / (MINI_R * 2);
  const turn = ((status.looking + Math.PI) * 180) / Math.PI;
  const near = places.filter((p) => (p.famous || (p.kind !== 'vending' && p.kind !== 'district')) && Math.hypot(p.x - status.x, p.z - status.z) < MINI_R * 1.45);
  const here = streetAt(streets, status.x, status.z);
  // Where the goal is off the map: an arrow at its edge.
  const pointer = (at: { x: number; z: number } | null) => {
    if (!at) return null;
    const d = Math.hypot(at.x - status.x, at.z - status.z);
    if (d < MINI_R * 0.9) return null;
    const k = (MINI_R * 0.86) / d;
    return { x: status.x + (at.x - status.x) * k, z: status.z + (at.z - status.z) * k };
  };
  const edge = pointer(destination?.door ?? quest);
  return (
    <div className="world-hud city-minimap" aria-hidden>
      <svg viewBox={`${-MINI_R} ${-MINI_R} ${MINI_R * 2} ${MINI_R * 2}`}>
        <g transform={`rotate(${turn}) translate(${-status.x} ${-status.z})`}>
          <Ground plan={plan} famous={famous} />
          <StreetNames streets={streets} px={px} near={{ x: status.x, z: status.z, r: MINI_R }} turn={turn} />
          {near.map((p) => (
            <Pin key={p.id} place={p} px={px * 1.25} selected={destination?.id === p.id} label={p.famous && p.kind !== 'tower'} turn={-turn} />
          ))}
          {companions.map((c) => (
            <g key={c.id} transform={`translate(${c.x} ${c.z}) rotate(${-turn}) scale(${1 / px})`} className="city-map__companion">
              <circle r={8} />
              <text y={3.5}>{c.name.slice(0, 1)}</text>
            </g>
          ))}
          {quest && <Goal at={quest} px={px} kind="quest" turn={-turn} />}
          {destination && <Goal at={destination.door} px={px} kind="destination" turn={-turn} />}
          {edge && (
            <g transform={`translate(${edge.x} ${edge.z}) rotate(${(Math.atan2(edge.z - status.z, edge.x - status.x) * 180) / Math.PI + 90}) scale(${1 / px})`} className="city-map__edge">
              <path d="M0 -8 L6 4 L-6 4 Z" />
            </g>
          )}
          <You status={status} px={px} rotate={-turn} />
        </g>
      </svg>
      <div className="city-minimap__north" style={{ transform: `rotate(${turn}deg) translateY(-76px)` }}>
        N
      </div>
      {here && (
        <div className="city-minimap__street">
          <Said phrase={here.name} language={language} />
        </div>
      )}
    </div>
  );
}
