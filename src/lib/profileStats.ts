import type { CompanionInstance, UserProfile } from '../core/types/database';
import type { ChatMessage } from '../core/types/chat';
import type { ReviewEntry, StudyCard } from '../core/types/study';
import { longestStreak, streak } from './study/day';
import { deckProgress, summarize } from './study/stats';
import { overallBondLevel } from './relationship';

/** What a stat is computed from. Only what is measured: nothing is made up. */
export interface StatInput {
  profile: UserProfile;
  cards: StudyCard[];
  reviews: ReviewEntry[];
  companions: CompanionInstance[];
  conversations: ChatMessage[][];
  today: string;
  restDay: boolean;
  /** Talent ranks awakened, all companions together. */
  talentRanks?: number;
}

export interface ProfileStat {
  id: string;
  label: string;
  value: (input: StatInput) => string;
}

const number = (n: number) => n.toLocaleString('en');

export const PROFILE_STATS: ProfileStat[] = [
  { id: 'level', label: 'Level', value: ({ profile }) => String(profile.accountLevel) },
  { id: 'xp', label: 'Experience', value: ({ profile }) => `${number(profile.experiencePoints)} XP` },
  { id: 'streak', label: 'Streak', value: ({ reviews, today, restDay }) => `${streak(new Set(reviews.map((r) => r.day)), today, restDay)} days` },
  { id: 'longest', label: 'Longest streak', value: ({ reviews, restDay }) => `${longestStreak(new Set(reviews.map((r) => r.day)), restDay)} days` },
  { id: 'days', label: 'Days studied', value: ({ reviews }) => number(new Set(reviews.map((r) => r.day)).size) },
  { id: 'reviews', label: 'Reviews', value: ({ reviews }) => number(reviews.length) },
  { id: 'minutes', label: 'Time studied', value: ({ reviews }) => hours(summarize(reviews).minutes) },
  { id: 'cards', label: 'Cards', value: ({ cards }) => number(cards.length) },
  { id: 'learned', label: 'Cards learned', value: ({ cards }) => number(deckProgress(cards).learned) },
  { id: 'mature', label: 'Mature cards', value: ({ cards }) => number(deckProgress(cards).mature) },
  {
    id: 'retention',
    label: 'Retention',
    value: ({ reviews }) => {
      const { retention } = summarize(reviews);
      return retention === null ? '–' : `${Math.round(retention * 100)}%`;
    },
  },
  { id: 'messages', label: 'Messages sent', value: ({ conversations }) => number(conversations.reduce((n, chat) => n + chat.filter((m) => m.sender === 'player').length, 0)) },
  { id: 'companions', label: 'Companions', value: ({ companions }) => String(companions.length) },
  { id: 'topBond', label: 'Highest bond', value: ({ companions }) => (companions.length ? `Lv ${Math.max(...companions.map((c) => overallBondLevel(c.relationshipStats)))}` : '–') },
  { id: 'abilities', label: 'Talent ranks awakened', value: ({ talentRanks }) => String(talentRanks ?? 0) },
  { id: 'gems', label: 'Gems', value: ({ profile }) => number(profile.gems) },
  { id: 'shards', label: 'Shards', value: ({ profile }) => number(profile.shards) },
  { id: 'since', label: 'Playing since', value: ({ profile }) => (profile.createdAt ? new Date(profile.createdAt).toLocaleDateString('en', { month: 'short', year: 'numeric' }) : '–') },
];

export const statById = (id: string): ProfileStat | undefined => PROFILE_STATS.find((s) => s.id === id);

export function hours(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} h`;
}
