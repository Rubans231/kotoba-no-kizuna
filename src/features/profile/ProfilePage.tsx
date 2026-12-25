import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowDown, ArrowUp, Check, Heart, ImagePlus, MoreHorizontal, Palette, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { ProfileSection } from '../../store/slices/createUiSlice';
import { CARD_TITLES } from '../../data/profileCards';
import { MAX_STATS_PER_CARD } from '../../data/cosmetics';
import { MAX_HIGHLIGHTS } from '../../core/types/profile';
import type { ProfileCard, ProfileCardKind } from '../../core/types/profile';
import { cardLimit, equipped, showcaseSlots } from '../../lib/cosmetics';
import { setFavourite } from '../../lib/favourite';
import { shift } from '../../lib/layout';
import { changeProfile, MAX_NAME, renameUser } from '../../lib/profileActions';
import { statById } from '../../lib/profileStats';
import type { StatInput } from '../../lib/profileStats';
import { today } from '../../lib/today';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { SplashArt } from '../art/components/SplashArt';
import { Heatmap } from '../home/Heatmap';
import { Modal } from '../shell/Modal';
import { Avatar } from '../shell/Avatar';
import { HeartButton } from '../favourite/Favourite';
import { ProfilePicture } from './ProfilePicture';
import { BondsCard, CardBody } from './ProfileCards';
import { ProfileHero } from './ProfileHero';
import { useHeroChoices, useHeroId, useOwnedCompanions } from './useHero';
import { AddCardPicker, CharacterPicker, LookPicker, PicturePicker, StatPicker, TitlePicker } from './ProfilePickers';
import '../../panels.css';
import './profile.css';

/**
 * The player's profile: who you are and what you've done on the left, your
 * favourite on her own stage on the right. Nothing hides behind an edit
 * mode: whatever can be changed shows a pencil on hover and changes where it
 * is (the picture, the name, the title, the stats, each card's ⋯ menu, her
 * stage), and "Look" changes the colours and styles.
 */

const SECTIONS: { id: ProfileSection; label: string }[] = [
  { id: 'info', label: 'Overview' },
  { id: 'companions', label: 'Companions' },
  { id: 'collection', label: 'Collection' },
  { id: 'activity', label: 'Activity' },
];

type Dialog = 'title' | 'picture' | 'stage' | 'add' | 'highlights' | { stats: string } | { gallery: string } | null;

/** The stat tiles under the name; the whole row is clickable to choose them. */
function Highlights({ ids, input, onEdit }: { ids: string[]; input: StatInput; onEdit: (() => void) | null }) {
  const stats = ids.map(statById).filter((s) => !!s);
  const tiles = stats.map((stat) => (
    <div key={stat!.id} className="pf-highlight">
      <strong>{stat!.value(input)}</strong>
      <span>{stat!.label}</span>
    </div>
  ));
  if (!onEdit) return <div className="pf-highlights">{tiles}</div>;
  return (
    <button className="pf-highlights pf-editable" onClick={onEdit} title="Choose the stats shown here">
      {tiles}
      <span className="pf-editable__pen">
        <Pencil size={13} /> Edit stats
      </span>
    </button>
  );
}

/** The name, written in place: click it, type, Enter or click away. */
function Name({ username }: { username: string }) {
  const shown = username.replace(/_/g, ' ');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(shown);
  if (editing) {
    return (
      <input
        className="field pf-name-input"
        autoFocus
        value={name}
        maxLength={MAX_NAME}
        aria-label="Name"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          renameUser(name);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setName(shown);
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <button className="pf-name pf-editable" onClick={() => setEditing(true)} title="Change your name">
      <h2>{shown}</h2>
      <Pencil size={14} className="pf-editable__icon" />
    </button>
  );
}

/** A card's own menu: what is on it, its width, its place, or away with it. */
function CardMenu({ card, first, last, onPick, onUpdate, onMove, onRemove }: {
  card: ProfileCard;
  first: boolean;
  last: boolean;
  onPick: (() => void) | null;
  onUpdate: (patch: Partial<ProfileCard>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const run = (action: () => void) => () => {
    action();
    setOpen(false);
  };
  return (
    <div className="pf-card__menu" ref={menu}>
      <button className="btn btn--ghost btn--icon" aria-label={`${CARD_TITLES[card.kind]}: options`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="pf-menu" role="menu">
          {onPick && (
            <button role="menuitem" onClick={run(onPick)}>
              <Pencil size={13} /> {card.kind === 'stats' ? 'Choose the stats' : 'Choose the art'}
            </button>
          )}
          <button role="menuitem" onClick={run(() => onUpdate({ cols: card.cols === 1 ? 2 : 1 }))}>
            {card.cols === 1 ? 'Make it wider' : 'Make it narrower'}
          </button>
          <button role="menuitem" disabled={first} onClick={run(() => onMove(-1))}>
            <ArrowUp size={13} /> Move up
          </button>
          <button role="menuitem" disabled={last} onClick={run(() => onMove(1))}>
            <ArrowDown size={13} /> Move down
          </button>
          <button role="menuitem" className="pf-menu__danger" onClick={run(onRemove)}>
            <Trash2 size={13} /> Remove the card
          </button>
        </div>
      )}
    </div>
  );
}

/** "About me", written where it is. */
function Bio({ bio }: { bio: string }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <textarea
        className="field"
        rows={4}
        maxLength={280}
        autoFocus
        value={bio}
        placeholder="Write something about yourself"
        aria-label="About me"
        onChange={(e) => changeProfile({ bio: e.target.value })}
        onBlur={() => setEditing(false)}
      />
    );
  }
  return (
    <button className="pf-bio pf-editable" onClick={() => setEditing(true)} title="Write about yourself">
      {bio || <span className="muted">Nothing written yet. Click to write something.</span>}
      <Pencil size={13} className="pf-editable__icon" />
    </button>
  );
}

/** Who stands on your stage (your favourite) and what of her is shown. */
function StagePicker({ onClose }: { onClose: () => void }) {
  const companions = useBoundStore((s) => s.companions);
  const heroId = useHeroId();
  const { options, choice } = useHeroChoices(heroId);
  const owned = useOwnedCompanions();
  const idOf = (characterId: string) => Object.values(companions).find((c) => c.characterId === characterId)?.instanceId ?? null;
  return (
    <Modal label="Your stage" onClose={onClose}>
      <div className="pf-picker-modal pf-stage-picker">
        <h3>Who stands on your profile</h3>
        <p className="muted">
          <Heart size={12} /> She becomes your favourite: she greets you and cheers you on in reviews too.
        </p>
        <div className="pf-stage-picker__who">
          {owned.map((c) => (
            <button
              key={c.characterId}
              className={`pf-face ${c.characterId === heroId ? 'pf-face--chosen' : ''}`}
              aria-pressed={c.characterId === heroId}
              onClick={() => {
                setFavourite(idOf(c.characterId));
                changeProfile({ hero: { characterId: c.characterId, media: useBoundStore.getState().settings.profile.hero.media } });
              }}
            >
              <Avatar characterId={c.characterId} size={56} />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
        <h4>What of her</h4>
        {options.length === 0 ? (
          <p className="muted">No art of her yet.</p>
        ) : (
          <div className="pf-stage-picker__what" role="listbox" aria-label="What of her">
            {options.map((o) => (
              <button
                key={o.value}
                role="option"
                aria-selected={o.value === choice}
                className={`btn btn--small ${o.value === choice ? 'btn--primary' : ''}`}
                onClick={() => changeProfile({ hero: { characterId: heroId || null, media: o.value } })}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        <div className="row row--end">
          <button className="btn btn--primary" onClick={onClose}>
            <Check size={14} /> Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Overview({ input }: { input: StatInput }) {
  const user = input.profile;
  const settings = useBoundStore((s) => s.settings.profile);
  const heroId = useHeroId();
  const [dialog, setDialog] = useState<Dialog>(null);
  const title = equipped(settings, 'title', settings.title);
  const cardStyle = equipped(settings, 'cardStyle', settings.cardStyle);
  const limit = cardLimit(settings);
  const slots = showcaseSlots(settings);
  const xp = Math.min(100, user.experiencePoints / 10);
  const save = (cards: ProfileCard[]) => changeProfile({ cards });
  const update = (card: ProfileCard, patch: Partial<ProfileCard>) => save(settings.cards.map((c) => (c === card ? { ...c, ...patch } : c)));
  const add = (kind: ProfileCardKind) =>
    save([...settings.cards, { id: `${kind}-${crypto.randomUUID().slice(0, 6)}`, kind, cols: kind === 'bonds' || kind === 'bio' ? 1 : 2, items: [] }]);
  const statsCard = typeof dialog === 'object' && dialog && 'stats' in dialog ? settings.cards.find((c) => c.id === dialog.stats) : undefined;
  const galleryCard = typeof dialog === 'object' && dialog && 'gallery' in dialog ? settings.cards.find((c) => c.id === dialog.gallery) : undefined;

  return (
    <div className="pf-overview">
      <div className="pf-overview__main">
        <header className="pf-id">
          <button className="pf-id__picture pf-editable" aria-label="Change the picture" title="Change the picture" onClick={() => setDialog('picture')}>
            <ProfilePicture size={96} />
            <span className="pf-editable__badge">
              <ImagePlus size={13} />
            </span>
          </button>
          <div className="pf-id__text">
            <Name username={user.username} />
            <button className={`pf-title pf-editable ${title.rotation === 'monthly' ? 'pf-title--shine' : ''}`} onClick={() => setDialog('title')} title="Change your title">
              {title.text} <Pencil size={11} className="pf-editable__icon" />
            </button>
            <span className="pf-level">
              Lv {user.accountLevel}
              <span className="pf-level__bar" title={`${user.experiencePoints} of 1000 XP to the next level`}>
                <i style={{ width: `${xp}%` }} />
              </span>
            </span>
          </div>
        </header>

        <Highlights ids={settings.highlights} input={input} onEdit={() => setDialog('highlights')} />

        <div className="pf-cards">
          {settings.cards.map((card, i) => (
            <section key={card.id} className={`pf-card pf-card--${cardStyle.id} pf-card--${card.cols}`}>
              <div className="pf-card__head">
                <h3>{CARD_TITLES[card.kind]}</h3>
                <CardMenu
                  card={card}
                  first={i === 0}
                  last={i === settings.cards.length - 1}
                  onPick={card.kind === 'stats' ? () => setDialog({ stats: card.id }) : card.kind === 'showcase' ? () => setDialog({ gallery: card.id }) : null}
                  onUpdate={(patch) => update(card, patch)}
                  onMove={(by) => save(shift(settings.cards, card, by))}
                  onRemove={() => save(settings.cards.filter((c) => c !== card))}
                />
              </div>
              {card.kind === 'bio' ? <Bio bio={settings.bio} /> : <CardBody card={card} input={input} bio={settings.bio} />}
            </section>
          ))}
          {settings.cards.length < limit && (
            <button className="pf-card pf-card--add" onClick={() => setDialog('add')}>
              <Plus size={18} /> Add a card ({settings.cards.length}/{limit})
            </button>
          )}
        </div>
      </div>

      {heroId ? <ProfileHero characterId={heroId} onChange={() => setDialog('stage')} /> : (
        <aside className="pf-stage pf-stage--none">
          <p className="muted">Choose your favourite companion to stand here.</p>
          <button className="btn btn--small" onClick={() => setDialog('stage')}>
            <Heart size={13} /> Choose
          </button>
        </aside>
      )}

      {dialog === 'title' && <TitlePicker onClose={() => setDialog(null)} />}
      {dialog === 'picture' && <PicturePicker onClose={() => setDialog(null)} />}
      {dialog === 'stage' && <StagePicker onClose={() => setDialog(null)} />}
      {dialog === 'add' && <AddCardPicker input={input} bio={settings.bio} onAdd={add} onClose={() => setDialog(null)} />}
      {dialog === 'highlights' && (
        <StatPicker title="Stats under your name" selected={settings.highlights} max={MAX_HIGHLIGHTS} input={input} onChange={(highlights) => changeProfile({ highlights })} onClose={() => setDialog(null)} />
      )}
      {statsCard && <StatPicker title="Stats on this card" selected={statsCard.items} max={MAX_STATS_PER_CARD} input={input} onChange={(items) => update(statsCard, { items })} onClose={() => setDialog(null)} />}
      {galleryCard && <CharacterPicker title="Splash arts on this card" selected={galleryCard.items} max={slots} onChange={(items) => update(galleryCard, { items })} onClose={() => setDialog(null)} />}
    </div>
  );
}

function Companions() {
  return (
    <section className="pf-card pf-card--solid pf-card--2 pf-wide">
      <h3>Your companions</h3>
      <p className="muted">The heart makes one your favourite: she stands on your profile, greets you and cheers you on.</p>
      <BondsCard all />
    </section>
  );
}

function CollectionItem({ characterId, name }: { characterId: string; name: string }) {
  const { splash } = useCompanionArt(characterId);
  const hero = useHeroId();
  const heroMedia = useBoundStore((s) => s.settings.profile.hero.media);
  const instanceId = useBoundStore((s) => Object.values(s.companions).find((c) => c.characterId === characterId)?.instanceId);
  const shown = hero === characterId && heroMedia === 'splash';
  return (
    <div className="pf-collected">
      <SplashArt characterId={characterId} width={160} />
      <div className="pf-collected__name">
        <strong>{name}</strong>
        {instanceId && <HeartButton instanceId={instanceId} size={14} />}
      </div>
      <button
        className="btn btn--small"
        disabled={shown || !splash}
        onClick={() => {
          if (instanceId) setFavourite(instanceId);
          changeProfile({ hero: { characterId, media: 'splash' } });
        }}
      >
        {shown ? 'On your profile' : 'Show on my profile'}
      </button>
    </div>
  );
}

function Collection() {
  const companions = useOwnedCompanions();
  return (
    <section className="pf-card pf-card--solid pf-card--2 pf-wide">
      <h3>Splash arts</h3>
      <div className="pf-collection">
        {companions.map((c) => (
          <CollectionItem key={c.characterId} {...c} />
        ))}
      </div>
    </section>
  );
}

function Activity({ input }: { input: StatInput }) {
  const ids = ['streak', 'longest', 'days', 'reviews', 'minutes', 'retention'];
  return (
    <div className="pf-wide">
      <Highlights ids={ids} input={input} onEdit={null} />
      <section className="pf-card pf-card--solid pf-card--2" style={{ marginTop: 16 }}>
        <h3>Activity</h3>
        <Heatmap />
      </section>
    </div>
  );
}

/** The player's profile, like the profile of a game: tabs on top, you on the left, your favourite on her stage. */
export function ProfilePage() {
  const [look, setLook] = useState(false);
  const section = useBoundStore((s) => s.profileSection);
  const setSection = useBoundStore((s) => s.setProfileSection);
  const user = useBoundStore((s) => s.profile);
  const settings = useBoundStore((s) => s.settings.profile);
  const restDay = useBoundStore((s) => s.settings.restDay);
  const cards = useBoundStore((s) => s.cards);
  const reviews = useBoundStore((s) => s.reviews);
  const companions = useBoundStore((s) => s.companions);
  const conversations = useBoundStore((s) => s.conversations);
  const ranks = useBoundStore((s) => s.settings.collection.talents.ranks);
  const splashFor = settings.background.startsWith('splash:') ? settings.background.slice(7) : '';
  const splash = useCompanionArt(splashFor).splash;

  const input = useMemo<StatInput | null>(
    () =>
      user && {
        profile: user,
        cards: Object.values(cards),
        reviews,
        companions: Object.values(companions),
        conversations: Object.values(conversations),
        today: today(),
        restDay,
        talentRanks: Object.values(ranks).reduce((sum, own) => sum + Object.values(own).reduce((a, b) => a + (b ?? 0), 0), 0),
      },
    [user, cards, reviews, companions, conversations, restDay, ranks],
  );
  if (!user || !input) return null;

  const background = equipped(settings, 'background', splashFor ? 'dusk' : settings.background);
  const useSplash = splashFor && splash;
  const style = { '--pf-accent': settings.accent || undefined } as CSSProperties;

  return (
    <div className="panel pf-page">
      <div className="pf-top">
        <h2>Profile</h2>
        <nav className="pf-tabs" aria-label="Profile sections">
          {SECTIONS.map((s) => (
            <button key={s.id} aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        <button className="btn btn--small" onClick={() => setLook(true)} title="Background, frame, card style and colour">
          <Palette size={13} /> Look
        </button>
        <button
          className="btn btn--small btn--ghost"
          title="Back to the default look"
          aria-label="Back to the default look"
          onClick={() => changeProfile({ background: 'dusk', frame: 'ring', cardStyle: 'solid', accent: '' })}
        >
          <RotateCcw size={13} />
        </button>
      </div>

      {/* A splash background is a backdrop: dimmed evenly, never blurred into her stage. */}
      <div className={`pf pf-bg--${useSplash ? 'splash' : background.id}`} style={useSplash ? { ...style, backgroundImage: `linear-gradient(rgba(12,14,20,0.78), rgba(12,14,20,0.9)), url(${splash})` } : style}>
        {section === 'info' && <Overview input={input} />}
        {section === 'companions' && <Companions />}
        {section === 'collection' && <Collection />}
        {section === 'activity' && <Activity input={input} />}
      </div>
      {look && <LookPicker onClose={() => setLook(false)} />}
    </div>
  );
}
