import { useState } from 'react';
import type { CSSProperties } from 'react';
import { ChevronRight, Ellipsis, Flame, Library, ListTodo, Plus, Search, Target } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { AppTab } from '../../store/slices/createUiSlice';
import { pageInfo } from '../../data/pages';
import type { PageTab } from '../../data/pages';
import { moveBefore, navFor, orderedTabs } from '../../lib/layout';
import { openPage } from '../../lib/openPage';
import { changeUi } from '../../lib/uiSettings';
import { pageName, useT } from '../../lib/i18n';
import { needsReview } from '../../core/types/studio';
import { countCards, useTodayCards } from '../../lib/useToday';
import { claimable } from '../../lib/commissions';
import { openDeck, startSession } from '../../lib/studyActions';
import { trickyCards } from '../../lib/study/stats';
import { ActivityLogToggle } from '../activityLog/components/ActivityLogToggle';
import { TrainingControls } from '../settings/components/TrainingControls';
import { PomodoroTimer } from '../pomodoro/PomodoroTimer';
import { cardStyleClasses, sidebarBackground } from '../../lib/cosmetics';
import { pageIcon, DRAG_TAB } from './pageIcons';
import { ProfilePicture } from '../profile/ProfilePicture';
import { DeckTree } from './DeckTree';
import { NewDeckModal } from './NewDeckModal';
import { SubjectSwitcher } from '../subjects/SubjectSwitcher';
import '../../panels.css';
import './shell.css';

const TRICKY_COUNT = 20;
const QUICK_MINUTES = 5;

/**
 * Navigation and decks. `narrow` shows only icons, for pages that need the
 * width.
 */
export function Sidebar({ narrow }: { narrow: boolean }) {
  useT();
  const activeTab = useBoundStore((s) => s.activeTab);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const profile = useBoundStore((s) => s.profile);
  const profileSettings = useBoundStore((s) => s.settings.profile);
  const look = sidebarBackground(profileSettings);
  // The card style of the profile page, on the sidebar's boxes (a bought background keeps its own fill).
  const card = look ? '' : cardStyleClasses(profileSettings);
  const cards = useBoundStore((s) => s.cards);
  const hasUnseenAbility = useBoundStore((s) => s.hasUnseenAbilityUnlock);
  const hasDesignToReview = useBoundStore((s) =>
    Object.values(s.companions).some((c) => needsReview(s.studioStates[c.characterId])),
  );
  const commissionsIn = useBoundStore((s) => s.settings.commissionsIn);
  const ui = useBoundStore((s) => s.settings.ui);
  const [over, setOver] = useState<string | null>(null);
  const hasReward = useBoundStore((s) => claimable(s.commissions) > 0);
  const { byDeck, all } = useTodayCards();
  // Open or closed by the player; null: open while one of its pages is shown.
  // Going to another page hands it back to that rule.
  const [moreOpen, setMoreOpen] = useState<boolean | null>(null);
  const [openedOn, setOpenedOn] = useState(activeTab);
  if (openedOn !== activeTab) {
    setOpenedOn(activeTab);
    if (moreOpen === false) setMoreOpen(null);
  }
  const [filter, setFilter] = useState<string | null>(null);
  const [addingDeck, setAddingDeck] = useState(false);

  const commissionsHere = commissionsIn === 'page';
  const nav = navFor(ui, commissionsHere);
  const more = nav.more;
  const dots: Partial<Record<AppTab, boolean>> = {
    abilities: hasUnseenAbility,
    studio: hasDesignToReview,
    [commissionsHere ? 'commissions' : 'chat']: hasReward,
  };
  const showMore = moreOpen ?? more.some((tab) => tab === activeTab);
  const dueCount = countCards(all);
  const tricky = trickyCards(Object.values(cards), TRICKY_COUNT);

  /** Dropped on a page: the dragged one takes its place, in its group. */
  const drop = (target: PageTab, dragged: string) => {
    if (!pageInfo(dragged) || dragged === target) return;
    const place = nav.more.includes(target) ? 'more' : 'main';
    changeUi({ navOrder: moveBefore(orderedTabs(ui), dragged as PageTab, target), navPlace: { ...ui.navPlace, [dragged]: place } });
  };

  const navButton = (tab: PageTab) => {
    const label = pageName(tab, pageInfo(tab)?.label ?? tab);
    const Icon = pageIcon(tab);
    return (
      <button
        key={tab}
        className={`nav-item ${over === tab ? 'nav-item--over' : ''}`}
        aria-current={activeTab === tab ? 'page' : undefined}
        title={narrow ? label : undefined}
        aria-label={label}
        draggable
        onDragStart={(e) => e.dataTransfer.setData(DRAG_TAB, tab)}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_TAB)) return;
          e.preventDefault();
          setOver(tab);
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(null);
          drop(tab, e.dataTransfer.getData(DRAG_TAB));
        }}
        onClick={() => openPage(tab)}
      >
        <Icon size={18} />
        {!narrow && <span>{label}</span>}
        {dots[tab] && <i className="nav-item__dot" />}
      </button>
    );
  };

  return (
    <aside className={`sidebar ${narrow ? 'sidebar--narrow' : ''}`}>
      <button className={`profile ${look ? `profile--look pf-bg--${look}` : card}`} style={look ? ({ '--pf-accent': 'var(--accent)' } as CSSProperties) : undefined} onClick={() => setActiveTab('profile')} aria-label="Your profile">
        <ProfilePicture size={narrow ? 36 : 40} />
        {!narrow && profile && (
          <>
            <span className="profile__name">{profile.username.replace(/_/g, ' ')}</span>
            <span className="profile__level" title={`${profile.experiencePoints} of 1000 XP to the next level`}>
              Lv {profile.accountLevel}
              <span className="profile__xp">
                <span style={{ width: `${profile.experiencePoints / 10}%` }} />
              </span>
            </span>
          </>
        )}
      </button>
      {!narrow && (
        <div className="currency">
          <SubjectSwitcher />
          <span>
            {profile?.gems ?? 0} gems
            <br />
            {profile?.shards ?? 0} shards
          </span>
        </div>
      )}

      <div className="sidebar__scroll">
        <nav>
          {nav.main.map(navButton)}
          {more.length > 0 && <button
            className="nav-item"
            aria-expanded={showMore}
            aria-label="More"
            title={narrow ? 'More' : undefined}
            onClick={() => setMoreOpen(!showMore)}
          >
            <Ellipsis size={18} />
            {!narrow && <span>More</span>}
            {!narrow && <ChevronRight size={16} className={`chevron ${showMore ? 'chevron--open' : ''}`} />}
            {!showMore && more.some((tab) => dots[tab]) && <i className="nav-item__dot" />}
          </button>}
          {showMore && more.map(navButton)}
        </nav>

        {!narrow && (
          <>
            <h2 className="sidebar__heading">Ready to go</h2>
            <button className="quick" disabled={dueCount === 0} onClick={() => startSession({ kind: 'due', deckId: null })}>
              <ListTodo size={16} /> Everything due <span>{dueCount}</span>
            </button>
            <button
              className="quick"
              disabled={dueCount === 0}
              onClick={() => startSession({ kind: 'due', deckId: null, minutes: QUICK_MINUTES })}
            >
              <Flame size={16} /> Just {QUICK_MINUTES} minutes
            </button>
            <button
              className="quick"
              disabled={tricky.length === 0}
              title="Extra practice on the cards you find hardest. Doesn't change their schedule."
              onClick={() => startSession({ kind: 'practice', title: 'Tricky cards', cardIds: tricky.map((c) => c.id) })}
            >
              <Target size={16} /> Tricky cards <span>{tricky.length}</span>
            </button>

            <div className="sidebar__heading sidebar__heading--decks">
              <h2>
                <button className="sidebar__heading-link" onClick={() => openPage('decks')}>Decks</button>
              </h2>
              <button aria-label="Find a deck" aria-pressed={filter !== null} onClick={() => setFilter(filter === null ? '' : null)}>
                <Search size={16} />
              </button>
              <button aria-label="New deck" onClick={() => setAddingDeck(true)}>
                <Plus size={17} />
              </button>
            </div>
            {filter !== null && (
              <input
                className="field"
                autoFocus
                value={filter}
                placeholder="Find a deck"
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setFilter(null)}
              />
            )}
            <DeckTree today={byDeck} filter={filter ?? ''} />
          </>
        )}
        {narrow && (
          <button className="nav-item" aria-label="Decks" title="Decks" aria-current={activeTab === 'decks' ? 'page' : undefined} onClick={() => openDeck(null)}>
            <Library size={18} />
            {dueCount > 0 && <i className="nav-item__dot nav-item__dot--due" />}
          </button>
        )}
      </div>

      <footer className="sidebar__footer">
        <PomodoroTimer compact={narrow} />
        <ActivityLogToggle narrow={narrow} />
        {!narrow && <TrainingControls compact />}
      </footer>
      {addingDeck && <NewDeckModal onClose={() => setAddingDeck(false)} />}
    </aside>
  );
}
