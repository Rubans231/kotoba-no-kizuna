import { useState } from 'react';
import type { CSSProperties } from 'react';
import { useBoundStore } from '../../store/useBoundStore';
import { equipped, sidebarBackground } from '../../lib/cosmetics';
import type { Cosmetic } from '../../data/cosmetics';
import { ProfilePicture } from './ProfilePicture';
import './profile.css';

/**
 * The player's own profile, small, with one look put on. Shown before buying,
 * so the player sees it on their name, picture and cards, not on a sample.
 */
export function ProfileMock({ item }: { item: Cosmetic }) {
  const settings = useBoundStore((s) => s.settings.profile);
  const user = useBoundStore((s) => s.profile);
  const background = item.kind === 'background' ? item.id : settings.background.startsWith('splash:') ? 'dusk' : equipped(settings, 'background', settings.background).id;
  const frame = item.kind === 'frame' ? item.id : equipped(settings, 'frame', settings.frame).id;
  const cardStyle = item.kind === 'cardStyle' ? item.id : equipped(settings, 'cardStyle', settings.cardStyle).id;
  const title = item.kind === 'title' ? item : equipped(settings, 'title', settings.title);
  const accent = { '--pf-accent': 'var(--accent)' } as CSSProperties;
  const name = (user?.username ?? 'You').replace(/_/g, ' ');
  const slot = item.kind === 'showcaseSlot' || item.kind === 'cardSlot';

  return (
    <div className={`pf-mock pf-bg--${background}`} style={accent} aria-label={`${item.name}, on your profile`} role="img">
      <div className="pf-mock__head">
        <ProfilePicture size={52} frame={frame} />
        <div>
          <strong>{name}</strong>
          <div><span className={`pf-title ${title.rotation === 'monthly' ? 'pf-title--shine' : ''}`}>{title.text}</span></div>
        </div>
      </div>
      <div className="pf-mock__cards">
        <span className={`pf-card pf-card--${cardStyle}`} style={accent} />
        <span className={`pf-card pf-card--${cardStyle}`} style={accent} />
      </div>
      {slot && <small className="pf-mock__note">{item.name}: {item.description}</small>}
    </div>
  );
}

/** The button at the top of the sidebar, with the look put on. Only the frame shows there. */
function SidebarMock({ item }: { item: Cosmetic }) {
  const settings = useBoundStore((s) => s.settings.profile);
  const user = useBoundStore((s) => s.profile);
  const frame = item.kind === 'frame' ? item.id : equipped(settings, 'frame', settings.frame).id;
  const shows = item.kind === 'frame' || item.kind === 'background';
  const look = sidebarBackground(settings, item.kind === 'background' ? item.id : undefined);
  return (
    <div className="pf-mock-side">
      <div className={`profile ${look ? `profile--look pf-bg--${look}` : ''}`} style={{ pointerEvents: 'none', '--pf-accent': 'var(--accent)' } as CSSProperties} role="img" aria-label={`${item.name}, in the sidebar`} >
        <ProfilePicture size={40} frame={frame} />
        <span className="profile__name">{(user?.username ?? 'You').replace(/_/g, ' ')}</span>
        <span className="profile__level">
          Lv {user?.accountLevel ?? 1}
          <span className="profile__xp">
            <span style={{ width: `${(user?.experiencePoints ?? 0) / 10}%` }} />
          </span>
        </span>
      </div>
      {!shows && <small className="pf-mock__note">The sidebar only shows the picture frame and background. This one appears on your profile page.</small>}
    </div>
  );
}

/** The look on the profile page, or in the sidebar, by the player's choice. */
export function LookPreviewSwitch({ item }: { item: Cosmetic }) {
  const [where, setWhere] = useState<'profile' | 'sidebar'>('profile');
  return (
    <div className="pf-mock-switch">
      <div className="pf-mock-switch__tabs" role="tablist" aria-label="Where to preview">
        {(['profile', 'sidebar'] as const).map((id) => (
          <button key={id} role="tab" aria-selected={where === id} className={`btn btn--small ${where === id ? 'btn--primary' : ''}`} onClick={() => setWhere(id)}>
            {id === 'profile' ? 'On your profile' : 'In the sidebar'}
          </button>
        ))}
      </div>
      {where === 'profile' ? <ProfileMock item={item} /> : <SidebarMock item={item} />}
    </div>
  );
}
