import type { Annotation, ChatMessage } from '../core/types/chat';
import type { Material, Subject } from '../core/types/subject';
import { getDb } from './db';

/** Subjects, their materials, and all chats. */

export async function loadSubjects(): Promise<Subject[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM subjects ORDER BY created_at', []);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    level: r.level,
    topics: JSON.parse(r.topics || '[]'),
    language: r.language,
    deckId: r.deck_id,
    schedule: JSON.parse(r.schedule || '[]'),
    createdAt: r.created_at,
  }));
}

export async function upsertSubject(s: Subject): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO subjects (id, name, description, level, topics, language, deck_id, schedule, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name, description = excluded.description, level = excluded.level, topics = excluded.topics,
       language = excluded.language, deck_id = excluded.deck_id, schedule = excluded.schedule`,
    [s.id, s.name, s.description, s.level, JSON.stringify(s.topics), s.language, s.deckId, JSON.stringify(s.schedule), s.createdAt],
  );
}

/** The subject with its materials and chats. Its deck is separate. */
export async function deleteSubject(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM subject_materials WHERE subject_id = ?', [id]);
  await db.execute(
    "DELETE FROM annotations WHERE message_id IN (SELECT id FROM chat_messages WHERE substr(conversation_id, 1, ?) = ?)",
    [id.length + 1, `${id}:`],
  );
  await db.execute('DELETE FROM chat_messages WHERE substr(conversation_id, 1, ?) = ?', [id.length + 1, `${id}:`]);
  await db.execute('DELETE FROM subjects WHERE id = ?', [id]);
}

/** One chat, by its exact id, with its explanations. */
export async function deleteConversation(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM annotations WHERE message_id IN (SELECT id FROM chat_messages WHERE conversation_id = ?)', [id]);
  await db.execute('DELETE FROM chat_messages WHERE conversation_id = ?', [id]);
}

/** Moves a whole chat to another id, e.g. to another companion. */
export async function moveConversation(from: string, to: string): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE chat_messages SET conversation_id = ? WHERE conversation_id = ?', [to, from]);
}

export async function loadMaterials(): Promise<Material[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM subject_materials ORDER BY created_at', []);
  return rows.map((r) => ({ id: r.id, subjectId: r.subject_id, title: r.title, url: r.url, text: r.text, createdAt: r.created_at }));
}

export async function insertMaterial(m: Material): Promise<void> {
  const db = await getDb();
  await db.execute('INSERT INTO subject_materials (id, subject_id, title, url, text, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    m.id, m.subjectId, m.title, m.url, m.text, m.createdAt,
  ]);
}

export async function deleteMaterial(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM subject_materials WHERE id = ?', [id]);
}

/** Every chat, oldest message first. */
export async function loadChats(): Promise<Record<string, ChatMessage[]>> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM chat_messages ORDER BY created_at, rowid', []);
  const chats: Record<string, ChatMessage[]> = {};
  for (const r of rows) {
    (chats[r.conversation_id] ??= []).push({
      id: r.id,
      conversationId: r.conversation_id,
      sender: r.sender,
      text: r.text,
      translation: r.translation,
      details: JSON.parse(r.details || '{}'),
      createdAt: r.created_at,
    });
  }
  return chats;
}

export async function upsertMessage(m: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO chat_messages (id, conversation_id, sender, text, translation, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET details = excluded.details`,
    [m.id, m.conversationId, m.sender, m.text, m.translation, JSON.stringify(m.details), m.createdAt],
  );
}

/** One message, with its explanations. */
export async function deleteMessage(id: string): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM annotations WHERE message_id = ?', [id]);
  await db.execute('DELETE FROM chat_messages WHERE id = ?', [id]);
}

export async function loadAnnotations(): Promise<Annotation[]> {
  const db = await getDb();
  const rows = await db.select<any[]>('SELECT * FROM annotations ORDER BY created_at', []);
  return rows.map((r) => ({
    id: r.id,
    messageId: r.message_id,
    start: r.start_offset,
    end: r.end_offset,
    meaning: r.meaning,
    context: r.context,
    createdAt: r.created_at,
  }));
}

export async function insertAnnotation(a: Annotation): Promise<void> {
  const db = await getDb();
  await db.execute(
    'INSERT INTO annotations (id, message_id, start_offset, end_offset, meaning, context, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [a.id, a.messageId, a.start, a.end, a.meaning, a.context, a.createdAt],
  );
}
