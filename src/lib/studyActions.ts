import { useBoundStore } from '../store/useBoundStore';
import type { CompanionPersona, Correction, VocabIntroduced } from '../core/types/companion';
import type { CardContent, Deck, Rating, ReviewEntry, SessionRequest, StudyCard } from '../core/types/study';
import type { Subject } from '../core/types/subject';
import * as studyDb from './studyDb';
import { saveProfile, saveSettings } from './db';
import { dayKey, endOfDay } from './study/day';
import { subtreeIds } from './study/decks';
import type { StudyData } from './study/queue';
import { advanceCommission } from './commissions';
import { notify } from './notify';
import { reviewedWith } from './talentActions';
import { today } from './today';

/** Everything that changes decks and cards: first in the store, then in the database. */

export const JAPANESE_DECK_ID = 'deck_japanese';
/** Set by the chat or the migration when a word was saved without a meaning. */
export const INCOMPLETE_TAG = 'incomplete';
/** Cards of the player's own mistakes, put right (learnCorrection). */
export const CORRECTION_TAG = 'correction';
const XP_PER_REVIEW = 5;
/** Longer than this and the player has walked off. */
const MAX_ANSWER_MS = 60_000;

let writes: Promise<void> = Promise.resolve();

/** Writes one after another: an undo must not overtake the answer it takes back. */
function persist(write: () => Promise<void>): void {
  writes = writes.then(write).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    useBoundStore.getState().addLog('error', `Couldn't save your study data: ${message}`);
  });
}

/** What the queue needs, from the store. */
export function studyDataFrom(s: Pick<ReturnType<typeof useBoundStore.getState>, 'decks' | 'cards' | 'reviews' | 'settings'>): StudyData {
  const { study, dayStartHour, extraNew } = s.settings;
  return {
    decks: s.decks,
    cards: s.cards,
    reviews: s.reviews,
    defaults: study,
    startHour: dayStartHour,
    extraNew: extraNew.day === dayKey(new Date(), dayStartHour) ? extraNew.decks : {},
  };
}

// ---------------------------------------------------------------------------
// Decks
// ---------------------------------------------------------------------------

export function saveDeck(deck: Deck): void {
  useBoundStore.getState().putDeck(deck);
  persist(() => studyDb.upsertDeck(deck));
}

export function createDeck(name: string, parentId: string | null, id: string = `deck_${crypto.randomUUID()}`): Deck {
  const deck: Deck = { id, parentId, name: name.trim(), description: '', options: {}, createdAt: new Date().toISOString() };
  saveDeck(deck);
  return deck;
}

/** The deck, its subdecks and all their cards. The review history stays, so the streak and heatmap do too. */
export function deleteDeck(deckId: string): void {
  const store = useBoundStore.getState();
  const decks = [...subtreeIds(store.decks, deckId)];
  const cards = Object.values(store.cards).filter((card) => decks.includes(card.deckId)).map((card) => card.id);
  if (store.openDeckId && decks.includes(store.openDeckId)) store.setOpenDeckId(null);
  store.removeFromStore({ decks, cards });
  persist(() => studyDb.deleteCards(cards));
  persist(() => studyDb.deleteDecks(decks));
}

/** Allows more new cards in a deck until the day is over. */
export function addExtraNew(deckId: string, count: number): void {
  const { settings, patchSettings } = useBoundStore.getState();
  const decks = settings.extraNew.day === today() ? settings.extraNew.decks : {};
  const extraNew = { day: today(), decks: { ...decks, [deckId]: (decks[deckId] ?? 0) + count } };
  patchSettings({ extraNew });
  void saveSettings({ extraNew });
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

export function newCard(deckId: string, content: CardContent, characterId: string | null = null): StudyCard {
  const now = new Date().toISOString();
  return {
    ...content,
    id: `card_${crypto.randomUUID()}`,
    deckId,
    characterId,
    state: 'new',
    due: now,
    stability: 0,
    difficulty: 0,
    scheduledDays: 0,
    step: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    suspended: false,
    buriedUntil: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function saveCards(cards: StudyCard[]): void {
  useBoundStore.getState().putCards(cards);
  persist(async () => {
    for (const card of cards) await studyDb.upsertCard(card);
  });
}

export function removeCards(ids: string[]): void {
  useBoundStore.getState().removeFromStore({ cards: ids });
  persist(() => studyDb.deleteCards(ids));
}

/** Hides a card until tomorrow. */
export function buryCard(card: StudyCard): void {
  const until = endOfDay(today(), useBoundStore.getState().settings.dayStartHour);
  saveCards([{ ...card, buriedUntil: until.toISOString() }]);
}

/** Cards with the same front in the same tree of decks. */
export function findDuplicates(front: string, deckId: string): StudyCard[] {
  const { decks, cards } = useBoundStore.getState();
  let root = deckId;
  while (decks[root]?.parentId) root = decks[root].parentId as string;
  const tree = subtreeIds(decks, root);
  const wanted = front.trim();
  return Object.values(cards).filter((card) => card.front.trim() === wanted && tree.has(card.deckId));
}

/** The deck for what a companion teaches: her own under Japanese, else the subject's. */
function deckForLesson(subject: Subject, persona: CompanionPersona | null): string {
  if (!useBoundStore.getState().decks[subject.deckId]) createDeck(subject.name, null, subject.deckId);
  if (subject.language !== 'ja' || !persona) return subject.deckId;
  const deckId = `deck_${persona.characterId}`;
  if (!useBoundStore.getState().decks[deckId]) createDeck(persona.specialty, subject.deckId, deckId);
  return deckId;
}

/**
 * Adds a card from a chat. If it is already there, only what is missing is
 * filled in: a companion of higher rarity may add the notes that the first one
 * left out. Returns the card's deck, and whether it is new.
 */
export function addFromChat(
  content: CardContent,
  subject: Subject,
  persona: CompanionPersona | null,
): { deckId: string; isNew: boolean } {
  const deckId = deckForLesson(subject, persona);
  const [existing] = findDuplicates(content.front, deckId);
  if (!existing) {
    saveCards([newCard(deckId, content, persona?.characterId ?? null)]);
    return { deckId, isNew: true };
  }
  const back = existing.back || content.back;
  saveCards([
    {
      ...existing,
      reading: existing.reading || content.reading,
      back,
      notes: existing.notes || content.notes,
      mnemonic: existing.mnemonic || content.mnemonic,
      tags: back ? existing.tags.filter((tag) => tag !== INCOMPLETE_TAG) : existing.tags,
    },
  ]);
  return { deckId: existing.deckId, isNew: false };
}

export function learnWord(word: VocabIntroduced, subject: Subject, persona: CompanionPersona): void {
  const related = word.related_words.length > 0 ? `Related: ${word.related_words.join(', ')}` : '';
  addFromChat(
    {
      front: word.word,
      reading: word.reading === word.word ? '' : word.reading,
      back: word.meaning,
      notes: [word.nuance, related].filter(Boolean).join('\n'),
      mnemonic: word.mnemonic,
      tags: word.meaning ? [] : [INCOMPLETE_TAG],
    },
    subject,
    persona,
  );
}

/**
 * A mistake the player made in a chat, to practise: their version on the
 * front, the right one on the back, and why in the notes. In a language, the
 * sentence said better; in any other subject, the idea put right.
 */
export function learnCorrection({ said, better, why }: Correction, subject: Subject, persona: CompanionPersona): void {
  addFromChat(
    { front: `${subject.language ? SAY_IT_BETTER : PUT_IT_RIGHT}${said}`, reading: '', back: better, notes: why, mnemonic: '', tags: [CORRECTION_TAG] },
    subject,
    persona,
  );
}

const SAY_IT_BETTER = 'Say it better: ';
const PUT_IT_RIGHT = 'Put it right: ';

/**
 * The player's mistakes still in these decks (cards of learnCorrection),
 * newest first, at most `limit`, with what they said. They leave the deck
 * once the player gets them right in a chat (`fixed` in a reply).
 */
export function correctionsIn(deckIds: Set<string>, limit: number): { card: StudyCard; said: string }[] {
  return Object.values(useBoundStore.getState().cards)
    .filter((card) => card.tags.includes(CORRECTION_TAG) && deckIds.has(card.deckId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map((card) => ({ card, said: card.front.replace(SAY_IT_BETTER, '').replace(PUT_IT_RIGHT, '') }));
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

/** Records an answer. `after` is the card as rescheduled, or null for extra practice. */
export function recordReview(card: StudyCard, rating: Rating, durationMs: number, after: StudyCard | null): ReviewEntry {
  const store = useBoundStore.getState();
  const entry: ReviewEntry = {
    id: crypto.randomUUID(),
    cardId: card.id,
    deckId: card.deckId,
    day: today(),
    reviewedAt: new Date().toISOString(),
    rating,
    stateBefore: card.state,
    durationMs: Math.min(Math.round(durationMs), MAX_ANSWER_MS),
    practice: after === null,
  };
  store.addReview(entry);
  persist(() => studyDb.insertReview(entry));
  if (after) saveCards([after]);

  store.addXp(XP_PER_REVIEW);
  const { profile } = useBoundStore.getState();
  if (profile) void saveProfile(profile);
  if (profile && store.profile && profile.accountLevel > store.profile.accountLevel) {
    notify({ id: 'level', kind: 'reward', title: `Level ${profile.accountLevel}`, text: 'Your reviews add up.' });
  }
  void advanceCommission('daily_review', 1);
  // Studying with her grows her talents (practice doesn't count).
  if (after) reviewedWith();
  return entry;
}

/** Takes an answer back. XP and commission progress stay. */
export function undoReview(cardBefore: StudyCard, reviewId: string): void {
  useBoundStore.getState().removeReview(reviewId);
  persist(() => studyDb.deleteReview(reviewId));
  saveCards([cardBefore]);
}

export function startSession(session: SessionRequest): void {
  const store = useBoundStore.getState();
  store.setSession(session);
  store.setActiveTab('study');
}

export function openDeck(deckId: string | null): void {
  const store = useBoundStore.getState();
  store.setOpenDeckId(deckId);
  store.setActiveTab('decks');
}

export function browse(query: string): void {
  const store = useBoundStore.getState();
  store.setBrowseQuery(query);
  store.setActiveTab('browse');
}
