import type { ReviewEntry, StudyCard } from '../../core/types/study';
import type { Observation } from './observations';
import type { Group } from './stats';
import { MIN_GROUP, confidentlyDifferent, percent, rate } from './stats';

/**
 * What is known about how the player learns: only what their own reviews and
 * conversations show beyond reasonable doubt (stats.ts). Nothing is
 * assumed. Only recent evidence counts, so the picture changes as they do.
 */
export interface Finding {
  id: string;
  /** For the player, and for the companions' instructions. */
  text: string;
  /** What it rests on, for the player. */
  evidence: string;
}

/** Evidence older than this no longer counts. */
export const WINDOW_DAYS = 120;

export interface Evidence {
  reviews: ReviewEntry[];
  cards: Record<string, StudyCard>;
  /** Who taught a card, by character ID. */
  nameOf: (characterId: string) => string | undefined;
  now: Date;
}

/** A due review of a learned card: practice and learning steps say nothing about memory. */
function recallReviews({ reviews, cards, now }: Evidence): { review: ReviewEntry; card: StudyCard }[] {
  const since = now.getTime() - WINDOW_DAYS * 86_400_000;
  return reviews
    .filter((r) => !r.practice && r.stateBefore === 'review' && Date.parse(r.reviewedAt) >= since)
    .flatMap((review) => (cards[review.cardId] ? [{ review, card: cards[review.cardId] }] : []));
}

const remembered = (review: ReviewEntry) => review.rating > 1;

function groupOf<T>(items: T[], hit: (item: T) => boolean): Group {
  return { hits: items.filter(hit).length, total: items.length };
}

/** One split of the reviews into two groups, and how to say a difference. */
interface Split<T> {
  id: string;
  in: (item: T) => boolean;
  better: (a: string, b: string) => string;
  worse: (a: string, b: string) => string;
}

function compare<T>(items: T[], hit: (item: T) => boolean, split: Split<T>, unit: string): Finding | null {
  const a = groupOf(items.filter(split.in), hit);
  const b = groupOf(items.filter((item) => !split.in(item)), hit);
  if (!confidentlyDifferent(a, b)) return null;
  const say = rate(a) > rate(b) ? split.better : split.worse;
  return { id: split.id, text: say(percent(a), percent(b)), evidence: `${a.total} and ${b.total} ${unit}` };
}

const PARTS_OF_DAY: [string, number, number][] = [
  ['in the morning', 5, 12],
  ['in the afternoon', 12, 18],
  ['in the evening', 18, 23],
  ['late at night', 23, 29],
];

function partOfDay(iso: string): string {
  const hour = new Date(iso).getHours();
  return PARTS_OF_DAY.find(([, from, to]) => (hour >= from && hour < to) || (hour + 24 >= from && hour + 24 < to))?.[0] ?? 'late at night';
}

/** What their flashcard reviews show about remembering. */
export function retentionFindings(evidence: Evidence): Finding[] {
  const items = recallReviews(evidence);
  const hit = ({ review }: { review: ReviewEntry }) => remembered(review);
  type Item = (typeof items)[number];
  const splits: Split<Item>[] = [
    {
      id: 'mnemonic',
      in: ({ card }) => card.mnemonic.trim() !== '',
      better: (a, b) => `Remembers cards with a memory hook better: ${a} against ${b} without one. Give a memory hook with new words.`,
      worse: (a, b) => `Memory hooks don't help: cards with one are remembered ${a}, without ${b}. Spend the words on examples instead.`,
    },
    {
      id: 'notes',
      in: ({ card }) => card.notes.trim() !== '',
      better: (a, b) => `Remembers cards with notes or an example better: ${a} against ${b}. Explain how a word is used, with an example.`,
      worse: (a, b) => `Cards with long notes are remembered less well (${a} against ${b}). Keep explanations short.`,
    },
  ];
  // Each companion who taught enough cards, against the others.
  const teachers = new Set(items.map(({ card }) => card.characterId).filter((id): id is string => Boolean(id)));
  for (const teacher of teachers) {
    const name = evidence.nameOf(teacher);
    if (!name) continue;
    splits.push({
      id: `teacher:${teacher}`,
      in: ({ card }) => card.characterId === teacher,
      better: (a, b) => `Remembers what ${name} teaches best: ${a} against ${b} for the others.`,
      worse: (a, b) => `Remembers what ${name} teaches less well: ${a} against ${b} for the others.`,
    });
  }
  for (const [part] of PARTS_OF_DAY) {
    splits.push({
      id: `time:${part}`,
      in: ({ review }) => partOfDay(review.reviewedAt) === part,
      better: (a, b) => `Remembers more when reviewing ${part}: ${a} against ${b} at other times.`,
      worse: (a, b) => `Remembers less when reviewing ${part}: ${a} against ${b} at other times.`,
    });
  }
  // Tiredness: the reviews late in a day's session against the first ones.
  const indexInDay = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const { review } of [...items].sort((x, y) => x.review.reviewedAt.localeCompare(y.review.reviewedAt))) {
    const n = counts.get(review.day) ?? 0;
    indexInDay.set(review.id, n);
    counts.set(review.day, n + 1);
  }
  splits.push({
    id: 'fatigue',
    in: ({ review }) => (indexInDay.get(review.id) ?? 0) >= 40,
    better: (a, b) => `Remembers more after the first 40 reviews of a day (${a} against ${b}): long sessions work.`,
    worse: (a, b) => `Remembers less after 40 reviews in a day: ${a} against ${b} before. Suggest a break around then.`,
  });
  return splits.map((split) => compare(items, hit, split, 'reviews')).filter((f): f is Finding => f !== null);
}

/** How much evidence there is so far, for the player. */
export function retentionEvidence(evidence: Evidence): { reviews: number; enough: boolean } {
  const reviews = recallReviews(evidence).length;
  return { reviews, enough: reviews >= MIN_GROUP * 2 };
}

/** Struggling: confused or frustrated, as their own words showed. */
const struggled = (o: Observation) => o.value === 'confused' || o.value === 'frustrated';
const answeredRight = (o: Observation) => o.value === 'correct';

/** A turn this long or longer is a long one. */
const LONG_TURN = 400;
/** After this much of a conversation, attention may drop. */
const LONG_SESSION_MINUTES = 20;

/** What their conversations show: what confuses them, when attention drops, who suits them. */
export function conversationFindings(observations: Observation[], nameOf: Evidence['nameOf'], now: Date): Finding[] {
  const since = now.getTime() - WINDOW_DAYS * 86_400_000;
  const recent = observations.filter((o) => Date.parse(o.at) >= since);
  const states = recent.filter((o) => o.kind === 'state');
  const answers = recent.filter((o) => o.kind === 'answer');
  const found: (Finding | null)[] = [
    compare(states, struggled, {
      id: 'long-turns',
      in: (o) => o.context.replyChars >= LONG_TURN,
      better: (a, b) => `Gets confused or frustrated more after long explanations: ${a} of the time against ${b} after short ones. Keep turns short.`,
      worse: (a, b) => `Copes better with long explanations than short ones (confused or frustrated ${a} against ${b}). Explain fully.`,
    }, 'messages'),
    compare(states, struggled, {
      id: 'many-words',
      in: (o) => o.context.replyWords >= 2,
      better: (a, b) => `Gets confused or frustrated more when a turn teaches several words: ${a} against ${b}. Teach one word at a time.`,
      worse: (a, b) => `Handles several new words in a turn well (confused or frustrated ${a} against ${b} with one).`,
    }, 'messages'),
    compare(answers, answeredRight, {
      id: 'attention',
      in: (o) => o.context.sessionMinutes >= LONG_SESSION_MINUTES,
      better: (a, b) => `Answers checks better later in a conversation: ${a} right after ${LONG_SESSION_MINUTES} minutes, ${b} before.`,
      worse: (a, b) => `Answers checks less well after ${LONG_SESSION_MINUTES} minutes of conversation: ${a} right against ${b} before. Suggest a break, or review, then.`,
    }, 'answers'),
  ];
  for (const characterId of new Set(recent.map((o) => o.characterId))) {
    const name = nameOf(characterId);
    if (!name) continue;
    found.push(
      compare(states, (o) => o.value === 'pleased', {
        id: `pleased:${characterId}`,
        in: (o) => o.characterId === characterId,
        better: (a, b) => `Is pleased more often with ${name}: ${a} of messages against ${b} with others.`,
        worse: (a, b) => `Is pleased less often with ${name}: ${a} of messages against ${b} with others.`,
      }, 'messages'),
      compare(answers, answeredRight, {
        id: `answers:${characterId}`,
        in: (o) => o.characterId === characterId,
        better: (a, b) => `Answers ${name}'s checks better: ${a} right against ${b} with others.`,
        worse: (a, b) => `Answers ${name}'s checks less well: ${a} right against ${b} with others.`,
      }, 'answers'),
    );
  }
  return found.filter((f): f is Finding => f !== null);
}

/** Everything known with confidence, retention first. */
export function allFindings(evidence: Evidence, observations: Observation[]): Finding[] {
  return [...retentionFindings(evidence), ...conversationFindings(observations, evidence.nameOf, evidence.now)];
}
