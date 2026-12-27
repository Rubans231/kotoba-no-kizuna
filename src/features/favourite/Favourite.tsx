import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Volume2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../../store/useBoundStore';
import { cheerFor, greetingFor, onCheer } from '../../lib/cheers';
import type { Cheer } from '../../lib/cheers';
import { toggleFavourite, useFavourite, setFavourite } from '../../lib/favourite';
import { usePersona } from '../../lib/personaResolver';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { artSrc } from '../../lib/artUrl';
import { today } from '../../lib/today';
import { changeSettings } from '../../lib/settings';
import { Toggle } from '../settings/components/Toggle';
import { Avatar } from '../shell/Avatar';
import { SaidText } from '../shell/SaidText';
import './favourite.css';

/** The heart on a companion: she is the favourite, or can be made it. */
export function HeartButton({ instanceId, size = 15, label = false }: { instanceId: string; size?: number; label?: boolean }) {
  const isFavourite = useBoundStore((s) => Boolean(s.companions[instanceId]?.isFavorite));
  const title = isFavourite ? 'Your favourite, who greets you and cheers you on. Click to undo.' : 'Make this your favourite, who greets you, cheers you on in reviews and stands on your profile';
  return (
    <button
      type="button"
      className={`heart ${isFavourite ? 'heart--on' : ''} ${label ? 'btn btn--small' : 'btn btn--icon btn--ghost'}`}
      aria-pressed={isFavourite}
      aria-label={isFavourite ? 'Your favourite' : 'Make this your favourite'}
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        toggleFavourite(instanceId);
      }}
    >
      <Heart size={size} fill={isFavourite ? 'currentColor' : 'none'} />
      {label && (isFavourite ? ' Favourite' : ' Favourite?')}
    </button>
  );
}

/** Her picture for a moment: the pose, else her sprite. */
function useCheerPicture(characterId: string, pose: string | null): string | null {
  const { sprite } = useCompanionArt(characterId);
  return pose ? artSrc(pose) : sprite;
}

/** Plays her voice line, unless something else is being said. */
function say(path: string | null): void {
  const { settings, speaking } = useBoundStore.getState();
  if (!path || !settings.cheers.voice || speaking) return;
  void invoke('play_voice_file', { path, volume: settings.voice.volume, speed: settings.voice.speed ?? 1 }).catch(() => undefined);
}

/** How long a pop-in stays: time to read it. */
const readMs = (text: string) => Math.min(9000, 3200 + text.length * 55);

/**
 * Her pop-in (src/lib/cheers.ts `cheer`): in a corner, her picture in the
 * moment's pose and what she says, spoken if voices are on. It goes by
 * itself; a click sends it away.
 */
export function CheerPopIn() {
  const [shown, setShown] = useState<Cheer | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(
    () =>
      onCheer((cheer) => {
        setShown(cheer);
        say(cheer.voice);
        window.clearTimeout(timer.current);
        // Time to read it, and what is under it.
        timer.current = window.setTimeout(() => setShown(null), readMs(`${cheer.text}${cheer.said.meaning ?? ''}`));
      }),
    [],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!shown) return null;
  return <CheerCard cheer={shown} onClose={() => setShown(null)} key={`${shown.moment}:${shown.text}`} />;
}

function CheerCard({ cheer, onClose }: { cheer: Cheer; onClose: () => void }) {
  const picture = useCheerPicture(cheer.characterId, cheer.pose);
  return (
    <button className={`cheer cheer--${cheer.moment}`} onClick={onClose} aria-live="polite" title="Click to close">
      {picture && <img className="cheer__picture" src={picture} alt="" draggable={false} />}
      <span className="cheer__bubble">
        <strong>{cheer.name}</strong>
        <SaidText said={cheer.said} language={cheer.language} as="span" />
      </span>
    </button>
  );
}

/**
 * On the home page: the favourite greets you, in her pose, with a line for
 * the time of day (spoken once a day). Without a favourite, a way to choose one.
 */
export function FavouriteGreeting() {
  const favourite = useFavourite();
  const companions = useBoundStore((s) => s.companions);
  const enabled = useBoundStore((s) => s.settings.cheers.enabled);
  const persona = usePersona(favourite?.characterId ?? '');
  // Again whenever the favourite changes: chosen here, the greeting follows at once.
  // Keyed on who she is, not on her record, so the line doesn't change when her bond does.
  const favouriteId = favourite?.characterId;
  const greeting = useMemo(() => (favouriteId ? cheerFor(greetingFor(new Date().getHours())) : null), [favouriteId]);
  const picture = useCheerPicture(favourite?.characterId ?? '', greeting?.pose ?? null);

  // Spoken the first time the home page is opened each day.
  useEffect(() => {
    if (!greeting) return;
    const key = `kotoba:greeted:${today()}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    say(greeting.voice);
  }, [greeting]);

  if (!enabled) return null;
  if (!favourite || !persona || !greeting) {
    const owned = Object.values(companions);
    if (owned.length === 0) return null;
    return (
      <section className="greeting greeting--choose card">
        <div>
          <strong>Choose your favourite</strong>
          <p className="muted">They greet you here, cheer you on in reviews and stand on your profile.</p>
        </div>
        <div className="greeting__choices">
          {owned.map((c) => (
            <button key={c.instanceId} className="greeting__choice" onClick={() => setFavourite(c.instanceId)} title="Make this your favourite">
              <Avatar characterId={c.characterId} size={44} />
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="greeting card">
      {picture && <img className="greeting__picture" src={picture} alt={persona.displayName} draggable={false} />}
      <div className="greeting__text">
        <span className="greeting__name">{persona.displayName}</span>
        <SaidText said={greeting.said} language={greeting.language} className="greeting__line" />
      </div>
      <div className="greeting__tools">
        {greeting.voice && (
          <button className="btn btn--icon btn--ghost" aria-label="Hear it" onClick={() => say(greeting.voice)}>
            <Volume2 size={16} />
          </button>
        )}
        <HeartButton instanceId={favourite.instanceId} />
      </div>
    </section>
  );
}

/** Settings > Companions: who the favourite is, and what she does. */
export function FavouriteSettings() {
  const favourite = useFavourite();
  const companions = useBoundStore((s) => s.companions);
  const cheers = useBoundStore((s) => s.settings.cheers);
  const change = (patch: Partial<typeof cheers>) => changeSettings({ cheers: { ...cheers, ...patch } });
  return (
    <section className="card">
      <h3>Your favourite</h3>
      <p className="muted">Your favourite greets you on the home page, pops in during reviews at a good streak or a rough patch, and stands on your profile. The words, voice and poses are made in the background.</p>
      <div className="greeting__choices" role="radiogroup" aria-label="Your favourite">
        {Object.values(companions).map((c) => (
          <button
            key={c.instanceId}
            role="radio"
            aria-checked={favourite?.instanceId === c.instanceId}
            className={`greeting__choice ${favourite?.instanceId === c.instanceId ? 'greeting__choice--on' : ''}`}
            onClick={() => setFavourite(favourite?.instanceId === c.instanceId ? null : c.instanceId)}
          >
            <Avatar characterId={c.characterId} size={44} />
          </button>
        ))}
      </div>
      <Toggle label="Greetings and cheers" hint="Off: no greeting, and no popping in." checked={cheers.enabled} onChange={(enabled) => change({ enabled })} />
      <Toggle label="During reviews" hint="At the start, at a good streak, at a rough patch, and at the end. Never on every card." checked={cheers.inReviews} onChange={(inReviews) => change({ inReviews })} />
      <Toggle label="In their voice" hint="Spoken when voices are installed. The home greeting speaks once a day." checked={cheers.voice} onChange={(voice) => change({ voice })} />
    </section>
  );
}
