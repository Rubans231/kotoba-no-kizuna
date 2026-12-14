import type { Deck, ReviewEntry, StudyCard } from '../core/types/study';
import { getDb } from './db';

/** Decks, cards, reviews and finished focus blocks. */

export async function loadDecks(): Promise<Deck[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM decks', []);
  return rows.map((r) => ({
    id: r.id,
    parentId: r.parent_id,
    name: r.name,
    description: r.description,
    options: JSON.parse(r.options || '{}'),
    createdAt: r.created_at,
  }));
}

export async function upsertDeck(deck: Deck): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO decks (id, parent_id, name, description, options, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       parent_id = excluded.parent_id, name = excluded.name, description = excluded.description, options = excluded.options`,
    [deck.id, deck.parentId, deck.name, deck.description, JSON.stringify(deck.options), deck.createdAt],
  );
}

export async function loadCards(): Promise<StudyCard[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM cards', []);
  return rows.map((r) => ({
    id: r.id,
    deckId: r.deck_id,
    front: r.front,
    reading: r.reading,
    back: r.back,
    notes: r.notes,
    mnemonic: r.mnemonic,
    tags: JSON.parse(r.tags || '[]'),
    characterId: r.character_id,
    state: r.state,
    due: r.due,
    stability: r.stability,
    difficulty: r.difficulty,
    scheduledDays: r.scheduled_days,
    step: r.step,
    reps: r.reps,
    lapses: r.lapses,
    lastReview: r.last_review,
    suspended: !!r.suspended,
    buriedUntil: r.buried_until,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function upsertCard(c: StudyCard): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO cards (id, deck_id, front, reading, back, notes, mnemonic, tags, character_id, state, due, stability,
                        difficulty, scheduled_days, step, reps, lapses, last_review, suspended, buried_until, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       deck_id = excluded.deck_id, front = excluded.front, reading = excluded.reading, back = excluded.back,
       notes = excluded.notes, mnemonic = excluded.mnemonic, tags = excluded.tags, state = excluded.state, due = excluded.due,
       stability = excluded.stability, difficulty = excluded.difficulty, scheduled_days = excluded.scheduled_days,
       step = excluded.step, reps = excluded.reps, lapses = excluded.lapses, last_review = excluded.last_review,
       suspended = excluded.suspended, buried_until = excluded.buried_until, updated_at = excluded.updated_at`,
    [
      c.id, c.deckId, c.front, c.reading, c.back, c.notes, c.mnemonic, JSON.stringify(c.tags), c.characterId, c.state, c.due,
      c.stability, c.difficulty, c.scheduledDays, c.step, c.reps, c.lapses, c.lastReview, c.suspended ? 1 : 0, c.buriedUntil,
      c.createdAt, c.updatedAt,
    ],
  );
}

async function deleteByIds(table: 'cards' | 'decks' | 'review_log', ids: string[]): Promise<void> {
  const db = await getDb();
  const CHUNK = 500; // SQLite limits the number of parameters
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    await db.execute(`DELETE FROM ${table} WHERE id IN (${chunk.map(() => '?').join(', ')})`, chunk);
  }
}

export const deleteCards = (ids: string[]) => deleteByIds('cards', ids);
export const deleteDecks = (ids: string[]) => deleteByIds('decks', ids);
export const deleteReview = (id: string) => deleteByIds('review_log', [id]);

/** Oldest first. */
export async function loadReviews(): Promise<ReviewEntry[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM review_log ORDER BY reviewed_at', []);
  return rows.map((r) => ({
    id: r.id,
    cardId: r.card_id,
    deckId: r.deck_id,
    day: r.day,
    reviewedAt: r.reviewed_at,
    rating: r.rating,
    stateBefore: r.state_before,
    durationMs: r.duration_ms,
    practice: !!r.practice,
  }));
}

export async function insertReview(r: ReviewEntry): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO review_log (id, card_id, deck_id, day, reviewed_at, rating, state_before, duration_ms, practice)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [r.id, r.cardId, r.deckId, r.day, r.reviewedAt, r.rating, r.stateBefore, r.durationMs, r.practice ? 1 : 0],
  );
}

export async function insertFocusBlock(day: string, minutes: number): Promise<void> {
  const db = await getDb();
  await db.execute('INSERT INTO focus_log (id, day, minutes, finished_at) VALUES (?, ?, ?, ?)', [
    crypto.randomUUID(),
    day,
    minutes,
    new Date().toISOString(),
  ]);
}

export async function countFocusBlocks(day: string): Promise<number> {
  const db = await getDb();
  const [{ n }] = await db.select<{ n: number }[]>('SELECT COUNT(*) AS n FROM focus_log WHERE day = ?', [day]);
  return n;
}
