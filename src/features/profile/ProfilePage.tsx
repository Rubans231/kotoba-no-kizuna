import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ImagePlus, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { ProfileSection } from '../../store/slices/createUiSlice';
import { CARD_TITLES } from '../../data/profileCards';
import { MAX_STATS_PER_CARD } from '../../data/cosmetics';
import { MAX_HIGHLIGHTS } from '../../core/types/profile';
import type { ProfileCard, ProfileCardKind } from '../../core/types/profile';
import { cardLimit, equipped, showcaseSlots } from '../../lib/cosmetics';
import { shift } from '../../lib/layout';
import { changeProfile, MAX_NAME, renameUser } from '../../lib/profileActions';
import { statById } from '../../lib/profileStats';
import type { StatInput } from '../../lib/profileStats';
import { today } from '../../lib/today';
import { useCompanionArt } from '../../lib/useCompanionArt';
import { SplashArt } from '../art/components/SplashArt';
import { Heatmap } from '../home/Heatmap';
import { ProfilePicture } from './ProfilePicture';
import { BondsCard, CardBody } from './ProfileCards';
import { ProfileHero } from './ProfileHero';
import { useHeroChoices, useHeroId, useOwnedCompanions } from './useHero';
import { AddCardPicker, CharacterPicker, LookPicker, PicturePicker, StatPicker, TitlePicker } from './ProfilePickers';
import '../../panels.css';
import './profile.css';

const SECTIONS: { id: ProfileSection; label: string }[] = [
  { id: 'info', label: 'Info' },
  { id: 'companions', label: 'Companions' },
  { id: 'collection', label: 'Collection' },
  { id: 'activity', label: 'Activity' },
];

type Dialog = 'title' | 'picture' | 'hero' | 'add' | 'highlights' | { stats: string } | { gallery: string } | null;

/** The stat tiles under the name. */
function Highlights({ ids, input, onEdit }: { ids: string[]; input: StatInput; onEdit: (() => void) | null }) {
  const stats = ids.map(statById).filter((s) => !!s);
  return (
    <div className="pf-highlights">
      {stats.map((stat) => (
        <div key={stat!.id} className="pf-highlight">
          <strong>{stat!.value(input)}</strong>
          <span>{stat!.label}</span>
        </div>
      ))}
      {onEdit && (
        <button className="pf-edit pf-highlight" onClick={onEdit}>
          <Pencil size={14} /> Stats
        </button>
      )}
    </div>
  );
}

/** The hero's own controls, on the profile itself: who, and which picture of her. */
function HeroControls({ onPick }: { onPick: () => void }) {
  const characterId = useHeroId();
  const { options, choice } = useHeroChoices(characterId);
  const [open, setOpen] = useState(false);
  return (
    <div className="pf-hero-controls">
      <button className="btn btn--small" onClick={onPick}>
        <UserRound size={13} /> Character
      </button>
      <div className="pf-pick">
        <span className="muted">Show</span>
        <button className="btn btn--small pf-pick__button" aria-haspopup="listbox" aria-expanded={open} disabled={options.length === 0} onClick={() => setOpen(!open)}>
          {options.find((o) => o.value === choice)?.label ?? 'No art yet'} <ChevronDown size={13} />
        </button>
        {open && (
          <div className="pf-pick__list" role="listbox" aria-label="What to show of her">
            {options.map((o) => (
              <button
                key={o.value}
                role="option"
                aria-selected={o.value === choice}
                className={o.value === choice ? 'pf-pick__on' : ''}
                onClick={() => {
                  changeProfile({ hero: { characterId: useBoundStore.getState().settings.profile.hero.characterId, media: o.value } });
                  setOpen(false);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Info({ input, editing }: { input: StatInput; editing: boolean }) {
  const user = input.profile;
  const settings = useBoundStore((s) => s.settings.profile);
  const heroId = useHeroId();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [name, setName] = useState(user.username.replace(/_/g, ' '));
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
    <div className="pf-info-page">
      {heroId && <ProfileHero characterId={heroId} />}
      <div className="pf-content">
        <header className="pf-header">
          {editing ? (
            <button className="pf-edit pf-edit--round" aria-label="Change the picture" onClick={() => setDialog('picture')}>
              <ProfilePicture size={104} />
              <span className="pf-edit__badge"><ImagePlus size={14} /></span>
            </button>
          ) : (
            <ProfilePicture size={104} />
          )}
          <div className="pf-header__text">
            {editing ? (
              <input
                className="field pf-name-input"
                value={name}
                maxLength={MAX_NAME}
                aria-label="Name"
                onChange={(e) => setName(e.target.value)}
                onBlur={() => renameUser(name)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            ) : (
              <h2>{user.username.replace(/_/g, ' ')}</h2>
            )}
            {editing ? (
              <button className="pf-title pf-edit" onClick={() => setDialog('title')}>
                {title.text} <Pencil size={11} />
              </button>
            ) : (
              <span className={`pf-title ${title.rotation === 'monthly' ? 'pf-title--shine' : ''}`}>{title.text}</span>
            )}
            <span className="pf-level">
              Lv {user.accountLevel}
              <span className="pf-level__bar" title={`${user.experiencePoints} of 1000 XP to the next level`}>
                <i style={{ width: `${xp}%` }} />
              </span>
            </span>
          </div>
        </header>

        <Highlights ids={settings.highlights} input={input} onEdit={editing ? () => setDialog('highlights') : null} />

        <div className="pf-cards">
          {settings.cards.map((card, i) => (
            <section key={card.id} className={`pf-card pf-card--${cardStyle.id} pf-card--${card.cols} ${editing ? 'pf-card--editing' : ''}`}>
              <h3>{CARD_TITLES[card.kind]}</h3>
              {editing && (
                <div className="pf-card__tools" role="toolbar" aria-label={CARD_TITLES[card.kind]}>
                  {card.kind === 'stats' && <button className="btn btn--small" onClick={() => setDialog({ stats: card.id })}><Pencil size={12} /> Stats</button>}
                  {card.kind === 'showcase' && <button className="btn btn--small" onClick={() => setDialog({ gallery: card.id })}><Pencil size={12} /> Art</button>}
                  <button className="btn btn--ghost btn--small" onClick={() => update(card, { cols: card.cols === 1 ? 2 : 1 })}>{card.cols === 1 ? 'Wider' : 'Narrower'}</button>
                  <button className="btn btn--ghost btn--icon" aria-label="Move up" disabled={i === 0} onClick={() => save(shift(settings.cards, card, -1))}><ArrowUp size={14} /></button>
                  <button className="btn btn--ghost btn--icon" aria-label="Move down" disabled={i === settings.cards.length - 1} onClick={() => save(shift(settings.cards, card, 1))}><ArrowDown size={14} /></button>
                  <button className="btn btn--ghost btn--icon" aria-label="Remove the card" onClick={() => save(settings.cards.filter((c) => c !== card))}><Trash2 size={14} /></button>
                </div>
              )}
              {editing && card.kind === 'bio' ? (
                <textarea className="field" rows={4} maxLength={280} value={settings.bio} placeholder="Write something about yourself" aria-label="About me" onChange={(e) => changeProfile({ bio: e.target.value })} />
              ) : (
                <CardBody card={card} input={input} bio={settings.bio} />
              )}
            </section>
          ))}
          {editing && (
            <button className="pf-card pf-card--add" disabled={settings.cards.length >= limit} onClick={() => setDialog('add')}>
              <Plus size={18} /> Add a card ({settings.cards.length}/{limit})
            </button>
          )}
        </div>
      </div>
      {editing && <HeroControls onPick={() => setDialog('hero')} />}

      {dialog === 'title' && <TitlePicker onClose={() => setDialog(null)} />}
      {dialog === 'picture' && <PicturePicker onClose={() => setDialog(null)} />}
      {dialog === 'hero' && (
        <CharacterPicker title="Who stands on your profile" selected={settings.hero.characterId ? [settings.hero.characterId] : []} max={1} onChange={([id]) => changeProfile({ hero: { characterId: id, media: settings.hero.media } })} onClose={() => setDialog(null)} />
      )}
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
    <div className="pf-content pf-content--wide">
      <section className="pf-card pf-card--solid pf-card--2">
        <h3>Your companions</h3>
        <BondsCard all />
      </section>
    </div>
  );
}

function CollectionItem({ characterId, name }: { characterId: string; name: string }) {
  const { splash } = useCompanionArt(characterId);
  const hero = useBoundStore((s) => s.settings.profile.hero);
  const shown = hero.characterId === characterId;
  return (
    <div className="pf-collected">
      <SplashArt characterId={characterId} width={160} />
      <strong>{name}</strong>
      <button className="btn btn--small" disabled={shown || !splash} onClick={() => changeProfile({ hero: { characterId, media: 'splash' } })}>
        {shown ? 'On your profile' : 'Show on my profile'}
      </button>
    </div>
  );
}

function Collection() {
  const companions = useOwnedCompanions();
  return (
    <div className="pf-content pf-content--wide">
      <section className="pf-card pf-card--solid pf-card--2">
        <h3>Splash arts</h3>
        <div className="pf-collection">
          {companions.map((c) => (
            <CollectionItem key={c.characterId} {...c} />
          ))}
        </div>
      </section>
    </div>
  );
}

function Activity({ input }: { input: StatInput }) {
  const ids = ['streak', 'longest', 'days', 'reviews', 'minutes', 'retention'];
  return (
    <div className="pf-content pf-content--wide">
      <Highlights ids={ids} input={input} onEdit={null} />
      <section className="pf-card pf-card--solid pf-card--2" style={{ marginTop: 16 }}>
        <h3>Activity</h3>
        <Heatmap />
      </section>
    </div>
  );
}

/** The player's profile, laid out like the profile of a game: sections on the left, the character on the right. */
export function ProfilePage() {
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<'look' | null>(null);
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
        <div className="pf-more">
          <button className="btn btn--small" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            More <ChevronDown size={13} />
          </button>
          {menu && (
            <div className="pf-more__menu" role="menu" onMouseLeave={() => setMenu(false)}>
              <button role="menuitem" onClick={() => { setSection('info'); setEditing(!editing); setMenu(false); }}>
                {editing ? 'Finish editing tiles' : 'Edit tiles'}
              </button>
              <button role="menuitem" onClick={() => { setDialog('look'); setMenu(false); }}>
                Change the look
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  changeProfile({ background: 'dusk', frame: 'ring', cardStyle: 'solid', accent: '' });
                  setMenu(false);
                }}
              >
                Back to the default look
              </button>
            </div>
          )}
        </div>
        {editing && (
          <button className="btn btn--small btn--primary" onClick={() => setEditing(false)}>
            <Check size={13} /> Done
          </button>
        )}
      </div>

      <div className={`pf ${editing ? 'pf--editing' : ''} pf-bg--${useSplash ? 'splash' : background.id}`} style={useSplash ? { ...style, backgroundImage: `linear-gradient(rgba(10,10,14,0.55), rgba(10,10,14,0.8)), url(${splash})` } : style}>
        <nav className="pf-rail" aria-label="Profile sections">
          {SECTIONS.map((s) => (
            <button key={s.id} aria-current={section === s.id ? 'page' : undefined} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        <div className="pf-main">
          {section === 'info' && <Info input={input} editing={editing} />}
          {section === 'companions' && <Companions />}
          {section === 'collection' && <Collection />}
          {section === 'activity' && <Activity input={input} />}
        </div>
      </div>
      {dialog === 'look' && <LookPicker onClose={() => setDialog(null)} />}
    </div>
  );
}
