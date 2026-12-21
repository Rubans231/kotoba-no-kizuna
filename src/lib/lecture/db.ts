import type { Assignment, Lecture, LectureTurn } from '../../core/types/lecture';
import { getDb } from '../db';

/** Lectures, what was said in them, and homework (migration 020). */

export async function loadLectures(): Promise<Lecture[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM lectures ORDER BY created_at DESC', []);
  return rows.map((r) => ({
    id: r.id,
    subjectId: r.subject_id,
    instanceId: r.instance_id,
    characterId: r.character_id,
    topic: r.topic,
    title: r.title,
    objectives: JSON.parse(r.objectives || '[]'),
    sections: JSON.parse(r.sections || '[]'),
    position: r.position,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function upsertLecture(l: Lecture): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO lectures (id, subject_id, instance_id, character_id, topic, title, objectives, sections, position, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, objectives = excluded.objectives, sections = excluded.sections,
       position = excluded.position, status = excluded.status, updated_at = excluded.updated_at`,
    [l.id, l.subjectId, l.instanceId, l.characterId, l.topic, l.title, JSON.stringify(l.objectives), JSON.stringify(l.sections), l.position, l.status, l.createdAt, l.updatedAt],
  );
}

/** The lecture, what was said in it, and its homework. */
export async function deleteLecture(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM lecture_turns WHERE lecture_id = ?', [id]);
  await db.execute('DELETE FROM assignments WHERE lecture_id = ?', [id]);
  await db.execute('DELETE FROM lectures WHERE id = ?', [id]);
}

/** Everything of a subject, when the subject goes. */
export async function deleteLecturesOf(subjectId: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM lecture_turns WHERE lecture_id IN (SELECT id FROM lectures WHERE subject_id = ?)', [subjectId]);
  await db.execute('DELETE FROM lectures WHERE subject_id = ?', [subjectId]);
  await db.execute('DELETE FROM assignments WHERE subject_id = ?', [subjectId]);
}

export async function loadTurns(): Promise<LectureTurn[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM lecture_turns ORDER BY created_at, rowid', []);
  return rows.map((r) => ({ id: r.id, lectureId: r.lecture_id, who: r.who, kind: r.kind, section: r.section, text: r.text, createdAt: r.created_at }));
}

export async function insertTurn(t: LectureTurn): Promise<void> {
  const db = await getDb();
  await db.execute('INSERT OR REPLACE INTO lecture_turns (id, lecture_id, who, kind, section, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    t.id, t.lectureId, t.who, t.kind, t.section, t.text, t.createdAt,
  ]);
}

export async function loadAssignments(): Promise<Assignment[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM assignments ORDER BY created_at DESC', []);
  return rows.map((r) => ({
    id: r.id,
    subjectId: r.subject_id,
    lectureId: r.lecture_id ?? null,
    instanceId: r.instance_id,
    characterId: r.character_id,
    title: r.title,
    instructions: r.instructions,
    kind: r.kind,
    dueOn: r.due_on,
    status: r.status,
    answer: r.answer,
    attempts: r.attempts,
    score: r.score ?? null,
    feedback: r.feedback,
    createdAt: r.created_at,
    submittedAt: r.submitted_at ?? null,
    gradedAt: r.graded_at ?? null,
  }));
}

export async function upsertAssignment(a: Assignment): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO assignments (id, subject_id, lecture_id, instance_id, character_id, title, instructions, kind, due_on, status, answer, attempts, score, feedback, created_at, submitted_at, graded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, answer = excluded.answer, attempts = excluded.attempts, score = excluded.score,
       feedback = excluded.feedback, submitted_at = excluded.submitted_at, graded_at = excluded.graded_at, due_on = excluded.due_on`,
    [a.id, a.subjectId, a.lectureId, a.instanceId, a.characterId, a.title, a.instructions, a.kind, a.dueOn, a.status, a.answer, a.attempts, a.score, a.feedback, a.createdAt, a.submittedAt, a.gradedAt],
  );
}

export async function deleteAssignment(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM assignments WHERE id = ?', [id]);
}
