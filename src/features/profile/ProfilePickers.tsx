import { useState } from 'react';
import type { ReactNode } from 'react';
import { Gem, Lock, Sparkles, Upload } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import { COSMETICS, KIND_LABEL } from '../../data/cosmetics';
import type { Cosmetic } from '../../data/cosmetics';
import type { ProfileCard, ProfileCardKind } from '../../core/types/profile';
import { CARD_TITLES } from '../../data/profileCards';
import { availability, equipped, owns, whyNotCosmetic } from '../../lib/cosmetics';
import { buyCosmetic, changeProfile, equipCosmetic, isWearable, uploadPicture } from '../../lib/profileActions';
import { endOfDay, addDays } from '../../lib/study/day';
import { nextMonthStart } from '../../lib/shop';
import { PROFILE_STATS } from '../../lib/profileStats';
import type { StatInput } from '../../lib/profileStats';
import { today } from '../../lib/today';
import { useNow } from '../../lib/useNow';
import { notify } from '../../lib/notify';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { Modal } from '../shell/Modal';
import { useOwnedCompanions } from './useHero';
import { Avatar } from '../shell/Avatar';
import { CardBody } from './ProfileCards';
import './profile.css';

function untilText(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `${Math.round(minutes / (24 * 60))} days`;
}

// ---------------------------------------------------------------------------
// Looks
// ---------------------------------------------------------------------------

/** A look drawn as itself. */
export function LookPreview({ item }: { item: Cosmetic }) {
  if (item.kind === 'background') return <span className={`pf-tile__preview pf-bg--${item.id}`} />;
  if (item.kind === 'frame') {
    return (
      <span className="pf-tile__preview pf-tile__preview--plain">
        <span className={`pf-avatar pf-frame--${item.id}`} style={{ width: 44, height: 44, padding: item.id === 'none' ? 0 : 4 }}>
          <span className="pf-avatar__initial" />
        </span>
      </span>
    );
  }
  if (item.kind === 'cardStyle') {
    return (
      <span className="pf-tile__preview pf-bg--dusk">
        <span className={`pf-card pf-card--${item.id}`} style={{ margin: 0, padding: 8, width: '70%', height: 34 }} />
      </span>
    );
  }
  return <span className="pf-tile__preview pf-tile__preview--plain">{item.text ?? item.name}</span>;
}

/** What is known of a look that is not owned: where it can be had, and buying it here. */
function ItemInfo({ item, onClose }: { item: Cosmetic; onClose: () => void }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const user = useBoundStore((s) => s.profile);
  const dayStartHour = useBoundStore((s) => s.settings.dayStartHour);
  const now = useNow(30_000);
  const [busy, setBusy] = useState(false);
  const day = today();
  const info = availability(item, profile, day);
  const problem = whyNotCosmetic(item, profile, { gems: user?.gems ?? 0, shards: user?.shards ?? 0 });
  const left =
    info.status === 'buy' && info.until === 'day'
      ? untilText(endOfDay(day, dayStartHour).getTime() - now)
      : info.status === 'buy' && info.until === 'month'
        ? untilText(endOfDay(addDays(nextMonthStart(day), -1), dayStartHour).getTime() - now)
        : null;

  const buy = async () => {
    setBusy(true);
    try {
      await buyCosmetic(item);
      if (isWearable(item)) equipCosmetic(item);
      notify({ id: `cosmetic:${item.id}`, kind: 'reward', title: item.name, text: isWearable(item) ? 'Yours now, and on your profile.' : 'Yours now.' });
      onClose();
    } catch (err) {
      notify({ id: `cosmetic:${item.id}`, kind: 'error', title: `Couldn't buy ${item.name}`, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pf-info" role="region" aria-label={item.name}>
      <LookPreview item={item} />
      <div className="pf-info__text">
        <strong>
          {item.name} {item.animated && <span className="pill pill--new">Animated</span>}
        </strong>
        {item.description && <span className="muted">{item.description}</span>}
        {info.status === 'buy' && (
          <span>
            {info.where}
            {left && ` (${left} left)`}.
          </span>
        )}
        {info.status === 'later' && <span>{info.where}</span>}
        {info.status === 'needs' && (
          <span>
            {info.where}, but you need "{info.first}" first.
          </span>
        )}
        {item.price && (
          <span className="shop-offer__price">
            {item.price.currency === 'gems' ? <Gem size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />} {item.price.amount} {item.price.currency}
            <span className="muted"> (you have {user?.[item.price.currency] ?? 0})</span>
          </span>
        )}
      </div>
      {(info.status === 'buy' || info.status === 'needs') && (
        <button className="btn btn--primary" disabled={Boolean(problem) || busy} title={problem ?? undefined} onClick={() => void buy()}>
          {busy ? 'Buying...' : problem ? problem : 'Buy and use'}
        </button>
      )}
    </div>
  );
}

function LookTile({ item, chosen, onPick, onInfo }: { item: Cosmetic; chosen: boolean; onPick: (item: Cosmetic) => void; onInfo: (item: Cosmetic) => void }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const has = owns(profile, item.id);
  return (
    <button className={`pf-tile ${chosen ? 'pf-tile--chosen' : ''} ${has ? '' : 'pf-tile--locked'}`} aria-pressed={chosen} onClick={() => (has ? onPick(item) : onInfo(item))}>
      <LookPreview item={item} />
      <span className="pf-tile__name">
        {!has && <Lock size={11} />} {item.name}
      </span>
    </button>
  );
}

const LOOK_KINDS = ['background', 'frame', 'cardStyle'] as const;

/** Backgrounds, frames and card styles, as they look. Not owned: what it is and how to get it, with buying right here. */
export function LookPicker({ onClose }: { onClose: () => void }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const companions = useOwnedCompanions();
  const [info, setInfo] = useState<Cosmetic | null>(null);
  const splash = profile.background.startsWith('splash:') ? profile.background.slice(7) : '';
  const current = { background: splash ? '' : equipped(profile, 'background', profile.background).id, frame: equipped(profile, 'frame', profile.frame).id, cardStyle: equipped(profile, 'cardStyle', profile.cardStyle).id };

  return (
    <Modal label="Change the look" onClose={onClose}>
      <div className="pf-picker-modal">
        <h3>Look</h3>
        {info && <ItemInfo item={info} onClose={() => setInfo(null)} />}
        {LOOK_KINDS.map((kind) => (
          <div key={kind}>
            <h4>{KIND_LABEL[kind]}</h4>
            <div className="pf-tiles">
              {COSMETICS.filter((c) => c.kind === kind)
                .sort((a, b) => Number(owns(profile, b.id)) - Number(owns(profile, a.id)))
                .map((item) => (
                  <LookTile key={item.id} item={item} chosen={current[kind] === item.id} onPick={equipCosmetic} onInfo={setInfo} />
                ))}
              {kind === 'background' &&
                companions.map((c) => <SplashBackgroundTile key={c.characterId} characterId={c.characterId} name={c.name} chosen={splash === c.characterId} />)}
            </div>
          </div>
        ))}
        <label className="setting">
          <span>
            Accent colour
            <small>For the frame, bars and glow of your profile.</small>
          </span>
          <span className="row">
            <input type="color" value={profile.accent || '#34afc1'} aria-label="Accent colour" onChange={(e) => changeProfile({ accent: e.target.value })} />
            <button className="btn btn--small" disabled={!profile.accent} onClick={() => changeProfile({ accent: '' })}>
              App's own
            </button>
          </span>
        </label>
        <div className="row row--end">
          <button className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

function SplashBackgroundTile({ characterId, name, chosen }: { characterId: string; name: string; chosen: boolean }) {
  const { splash } = useCompanionArt(characterId);
  if (!splash) return null;
  return (
    <button className={`pf-tile ${chosen ? 'pf-tile--chosen' : ''}`} aria-pressed={chosen} onClick={() => changeProfile({ background: `splash:${characterId}` })}>
      <span className="pf-tile__preview" style={{ backgroundImage: `url(${splash})`, backgroundPosition: 'top' }} />
      <span className="pf-tile__name">{name}'s art</span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Title and picture
// ---------------------------------------------------------------------------

export function TitlePicker({ onClose }: { onClose: () => void }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const [info, setInfo] = useState<Cosmetic | null>(null);
  const chosen = equipped(profile, 'title', profile.title).id;
  return (
    <Modal label="Choose a title" onClose={onClose}>
      <div className="pf-picker-modal">
        <h3>Title</h3>
        {info && <ItemInfo item={info} onClose={() => setInfo(null)} />}
        <div className="pf-tiles">
          {COSMETICS.filter((c) => c.kind === 'title')
            .sort((a, b) => Number(owns(profile, b.id)) - Number(owns(profile, a.id)))
            .map((item) => (
              <LookTile key={item.id} item={item} chosen={chosen === item.id} onPick={(i) => { equipCosmetic(i); onClose(); }} onInfo={setInfo} />
            ))}
        </div>
      </div>
    </Modal>
  );
}

export function PicturePicker({ onClose }: { onClose: () => void }) {
  const profile = useBoundStore((s) => s.settings.profile);
  const companions = useOwnedCompanions();
  const picked = profile.picture.kind === 'companion' ? (profile.picture.characterId ?? '') : null;
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      await uploadPicture(file);
      onClose();
    } catch (err) {
      notify({ id: 'profile-picture', kind: 'error', title: "Couldn't use that picture", text: err instanceof Error ? err.message : String(err) });
    }
  };
  return (
    <Modal label="Choose a picture" onClose={onClose} small>
      <div className="pf-picker-modal">
        <h3>Picture</h3>
        <div className="pf-faces">
          <button className={`pf-face ${picked === '' ? 'pf-face--chosen' : ''}`} onClick={() => { changeProfile({ picture: { kind: 'companion', characterId: null } }); onClose(); }} title="The companion you chat with">
            Active
          </button>
          {companions.map((c) => (
            <button key={c.characterId} className={`pf-face ${picked === c.characterId ? 'pf-face--chosen' : ''}`} title={c.name} aria-label={c.name} onClick={() => { changeProfile({ picture: { kind: 'companion', characterId: c.characterId } }); onClose(); }}>
              <Avatar characterId={c.characterId} size={44} />
            </button>
          ))}
          <label className={`pf-face ${profile.picture.kind === 'upload' ? 'pf-face--chosen' : ''}`} title="Use an image from your computer" style={{ cursor: 'pointer' }}>
            <Upload size={18} />
            <input type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
        <p className="muted">An image of your own is cut to a square and kept on this computer only.</p>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Characters, stats, cards
// ---------------------------------------------------------------------------

function SplashTile({ characterId, name, chosen, onPick }: { characterId: string; name: string; chosen: boolean; onPick: () => void }) {
  const { splash, avatar } = useCompanionArt(characterId);
  const src = splash ?? avatar;
  return (
    <button className={`pf-tile pf-tile--splash ${chosen ? 'pf-tile--chosen' : ''}`} aria-pressed={chosen} onClick={onPick}>
      <span className="pf-tile__preview" style={src ? { backgroundImage: `url(${src})`, backgroundPosition: 'top' } : undefined} />
      <span className="pf-tile__name">{name}</span>
    </button>
  );
}

/** Characters as their art, to take one (hero), or several up to a limit (the gallery). */
export function CharacterPicker({ title, selected, max, onChange, onClose }: { title: string; selected: string[]; max: number; onChange: (ids: string[]) => void; onClose: () => void }) {
  const companions = useOwnedCompanions();
  const toggle = (id: string) => {
    if (max === 1) return onChange([id]);
    if (selected.includes(id)) onChange(selected.filter((s) => s !== id));
    else if (selected.length < max) onChange([...selected, id]);
  };
  return (
    <Modal label={title} onClose={onClose}>
      <div className="pf-picker-modal">
        <h3>{title}</h3>
        {max > 1 && <p className="muted">{selected.length} of {max}. More room is a purchase away.</p>}
        <div className="pf-tiles pf-tiles--tall">
          {companions.map((c) => (
            <SplashTile key={c.characterId} characterId={c.characterId} name={c.name} chosen={selected.includes(c.characterId)} onPick={() => toggle(c.characterId)} />
          ))}
        </div>
        <div className="row row--end">
          <button className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Stats as the tiles they will be, with what they say now. */
export function StatPicker({ title, selected, max, input, onChange, onClose }: { title: string; selected: string[]; max: number; input: StatInput; onChange: (ids: string[]) => void; onClose: () => void }) {
  return (
    <Modal label={title} onClose={onClose}>
      <div className="pf-picker-modal">
        <h3>{title}</h3>
        <p className="muted">{selected.length} of {max}. Click to show or hide.</p>
        <div className="pf-stats pf-stats--pick">
          {PROFILE_STATS.map((stat) => {
            const on = selected.includes(stat.id);
            return (
              <button
                key={stat.id}
                className={`pf-stat pf-stat--pick ${on ? 'pf-stat--on' : ''}`}
                aria-pressed={on}
                disabled={!on && selected.length >= max}
                onClick={() => onChange(on ? selected.filter((s) => s !== stat.id) : [...selected, stat.id])}
              >
                <span className="pf-stat__value">{stat.value(input)}</span>
                <span className="pf-stat__label">{stat.label}</span>
              </button>
            );
          })}
        </div>
        <div className="row row--end">
          <button className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** The kinds of card to add, each shown small with the player's own data in it. */
export function AddCardPicker({ input, bio, onAdd, onClose }: { input: StatInput; bio: string; onAdd: (kind: ProfileCardKind) => void; onClose: () => void }) {
  const kinds = Object.keys(CARD_TITLES) as ProfileCardKind[];
  const sample = (kind: ProfileCardKind): ProfileCard => ({
    id: kind,
    kind,
    cols: 1,
    items: kind === 'stats' ? ['level', 'streak', 'reviews', 'mature'] : [],
  });
  return (
    <Modal label="Add a card" onClose={onClose}>
      <div className="pf-picker-modal">
        <h3>Add a card</h3>
        <div className="gallery__row">
          {kinds.map((kind) => (
            <button key={kind} className="gallery__card" onClick={() => { onAdd(kind); onClose(); }} aria-label={`Add ${CARD_TITLES[kind]}`}>
              <span className="gallery__preview" aria-hidden>
                <span className="gallery__live pf-sample" style={{ width: 560 }} inert>
                  <PreviewCard card={sample(kind)} input={input} bio={bio} />
                </span>
              </span>
              <span className="gallery__name">{CARD_TITLES[kind]}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function PreviewCard({ card, input, bio }: { card: ProfileCard; input: StatInput; bio: string }): ReactNode {
  const style = useBoundStore((s) => s.settings.profile.cardStyle);
  return (
    <section className={`pf-card pf-card--${style}`} style={{ margin: 0 }}>
      <h3>{CARD_TITLES[card.kind]}</h3>
      <CardBody card={card} input={input} bio={bio} />
    </section>
  );
}
