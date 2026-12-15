import { useState } from 'react';
import {
  Archive, ChevronRight, ClipboardCheck, Dices, Ellipsis, Flame, FlaskConical, Home, Library, ListTodo, MessageCircle, Palette,
  BookMarked, GraduationCap, Plus, Search, Settings, ChartColumn, ShoppingBag, Sparkles, SquarePen, Target, Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useBoundStore } from '../../store/useBoundStore';
import type { AppTab } from '../../store/slices/createUiSlice';
import { needsReview } from '../../core/types/studio';
import { countCards, useTodayCards } from '../../lib/useToday';
import { claimable } from '../../lib/commissions';
import { openSubject } from '../../lib/subjectActions';
import { openDeck, startSession } from '../../lib/studyActions';
import { trickyCards } from '../../lib/study/stats';
import { ActivityLogToggle } from '../activityLog/components/ActivityLogToggle';
import { TrainingControls } from '../settings/components/TrainingControls';
import { PomodoroTimer } from '../pomodoro/PomodoroTimer';
import { Avatar } from './Avatar';
import { DeckTree } from './DeckTree';
import { NewDeckModal } from './NewDeckModal';
import { SubjectSwitcher } from '../subjects/SubjectSwitcher';
import '../../panels.css';
import './shell.css';

interface NavItem {
  tab: AppTab;
  label: string;
  icon: LucideIcon;
}

const MAIN: NavItem[] = [
  { tab: 'home', label: 'Home', icon: Home },
  { tab: 'add', label: 'Add', icon: SquarePen },
  { tab: 'browse', label: 'Browse', icon: Search },
  { tab: 'stats', label: 'Stats', icon: ChartColumn },
  { tab: 'chat', label: 'Chat', icon: MessageCircle },
  { tab: 'headmaster', label: 'Headmaster', icon: GraduationCap },
  { tab: 'subjects', label: 'Subjects', icon: BookMarked },
  { tab: 'gacha', label: 'Summon', icon: Sparkles },
  { tab: 'shop', label: 'Shop', icon: ShoppingBag },
  { tab: 'settings', label: 'Settings', icon: Settings },
];
const MORE: NavItem[] = [
  { tab: 'commissions', label: 'Commissions', icon: ClipboardCheck },
  { tab: 'random', label: 'Random banner', icon: Dices },
  { tab: 'abilities', label: 'Abilities', icon: Zap },
  { tab: 'studio', label: 'Studio', icon: Palette },
  { tab: 'archive', label: 'Archive', icon: Archive },
  { tab: 'sandbox', label: 'Sandbox', icon: FlaskConical },
];

const TRICKY_COUNT = 20;
const QUICK_MINUTES = 5;

/**
 * Navigation and decks. `narrow` shows only icons, for pages that need the
 * width.
 */
export function Sidebar({ narrow }: { narrow: boolean }) {
  const activeTab = useBoundStore((s) => s.activeTab);
  const setActiveTab = useBoundStore((s) => s.setActiveTab);
  const profile = useBoundStore((s) => s.profile);
  const buddy = useBoundStore((s) => s.companions[s.activeCompanionId ?? '']?.characterId);
  const cards = useBoundStore((s) => s.cards);
  const hasUnseenAbility = useBoundStore((s) => s.hasUnseenAbilityUnlock);
  const setHasUnseenAbility = useBoundStore((s) => s.setHasUnseenAbilityUnlock);
  const hasDesignToReview = useBoundStore((s) =>
    Object.values(s.companions).some((c) => needsReview(s.studioStates[c.characterId])),
  );
  const commissionsIn = useBoundStore((s) => s.settings.commissionsIn);
  const hasReward = useBoundStore((s) => claimable(s.commissions) > 0);
  const { byDeck, all } = useTodayCards();
  const [moreOpen, setMoreOpen] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);
  const [addingDeck, setAddingDeck] = useState(false);

  const commissionsHere = commissionsIn === 'page';
  const more = MORE.filter((item) => item.tab !== 'commissions' || commissionsHere);
  const dots: Partial<Record<AppTab, boolean>> = {
    abilities: hasUnseenAbility,
    studio: hasDesignToReview,
    [commissionsHere ? 'commissions' : 'chat']: hasReward,
  };
  const showMore = moreOpen || more.some((item) => item.tab === activeTab);
  const dueCount = countCards(all);
  const tricky = trickyCards(Object.values(cards), TRICKY_COUNT);

  const navButton = ({ tab, label, icon: Icon }: NavItem) => (
    <button
      key={tab}
      className="nav-item"
      aria-current={activeTab === tab ? 'page' : undefined}
      title={narrow ? label : undefined}
      aria-label={label}
      onClick={() => {
        if (tab === 'home') return openDeck(null);
        if (tab === 'subjects') return openSubject(null);
        if (tab === 'abilities') setHasUnseenAbility(false);
        setActiveTab(tab);
      }}
    >
      <Icon size={18} />
      {!narrow && <span>{label}</span>}
      {dots[tab] && <i className="nav-item__dot" />}
    </button>
  );

  return (
    <aside className={`sidebar ${narrow ? 'sidebar--narrow' : ''}`}>
      <button className="profile" onClick={() => setActiveTab('stats')} aria-label="Your statistics">
        {buddy && <Avatar characterId={buddy} size={narrow ? 36 : 40} />}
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
          {MAIN.map(navButton)}
          <button
            className="nav-item"
            aria-expanded={showMore}
            aria-label="More"
            title={narrow ? 'More' : undefined}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <Ellipsis size={18} />
            {!narrow && <span>More</span>}
            {!narrow && <ChevronRight size={16} className={`chevron ${showMore ? 'chevron--open' : ''}`} />}
            {!showMore && more.some((item) => dots[item.tab]) && <i className="nav-item__dot" />}
          </button>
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
              <h2>Decks</h2>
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
          <button className="nav-item" aria-label="Decks" title="Decks" onClick={() => openDeck(null)}>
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
