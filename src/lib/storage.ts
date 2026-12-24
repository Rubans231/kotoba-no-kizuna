import { invoke } from '@tauri-apps/api/core';
import { useBoundStore } from '../store/useBoundStore';
import { getDb } from './db';

/**
 * Settings > Storage: what the generated pictures and videos take, and removing
 * the ones nothing uses. A file is used when its name is anywhere in the
 * database (any table, the settings' JSON too), except in the Archive: the
 * Archive keeps every image ever made, and its old versions can go. Files
 * younger than a few minutes always stay: a render may be on its way in.
 */

export interface MediaFile {
  path: string;
  bytes: number;
  /** ms since the epoch. */
  modified: number;
}

export interface MediaScan {
  images: MediaFile[];
  comfy: MediaFile[];
  comfyDir: string | null;
}

export interface TrimPlan {
  /** Used by something: stays. */
  used: MediaFile[];
  /** Nothing refers to them. */
  unused: MediaFile[];
  /** Only the Archive refers to them: pictures that were rejected or replaced. */
  archive: MediaFile[];
  /** ComfyUI's copies of renders (the app keeps its own) and the references the app uploaded to it. */
  comfy: MediaFile[];
  comfyDir: string | null;
}

/** Younger than this, a file stays whatever it looks like. */
export const GRACE_MS = 10 * 60_000;

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
export const totalBytes = (files: MediaFile[]) => files.reduce((sum, f) => sum + f.bytes, 0);

/** Sorts the files. `text` is everything in the database but the Archive; `archived` the Archive's paths. Pure. */
export function planTrim(scan: MediaScan, text: string, archived: Set<string>, now: number): TrimPlan {
  const plan: TrimPlan = { used: [], unused: [], archive: [], comfy: [], comfyDir: scan.comfyDir };
  const archivedNames = new Set([...archived].map(fileName));
  for (const file of scan.images) {
    const name = fileName(file.path);
    if (now - file.modified < GRACE_MS || text.includes(name)) plan.used.push(file);
    else if (archivedNames.has(name)) plan.archive.push(file);
    else plan.unused.push(file);
  }
  plan.comfy = scan.comfy.filter((f) => now - f.modified >= GRACE_MS);
  return plan;
}

/** Everything in the database except the Archive, as one text to search for file names in. */
async function databaseText(): Promise<string> {
  const db = await getDb();
  const tables = await db.select<{ name: string }[]>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('character_images', 'sqlite_sequence', '_sqlx_migrations')",
    [],
  );
  const parts: string[] = [];
  for (const { name } of tables) parts.push(JSON.stringify(await db.select<unknown[]>(`SELECT * FROM "${name.replace(/"/g, '""')}"`, [])));
  return parts.join('\n');
}

export async function scanStorage(): Promise<TrimPlan> {
  const [scan, text] = await Promise.all([invoke<MediaScan>('scan_media'), databaseText()]);
  const archived = new Set(useBoundStore.getState().characterImages.map((image) => image.path));
  return planTrim(scan, text, archived, Date.now());
}

/** Deletes these files, and the Archive's entries for them. Returns what was freed. */
export async function trim(files: MediaFile[]): Promise<{ files: number; bytes: number }> {
  const paths = files.map((f) => f.path);
  const freed = await invoke<{ files: number; bytes: number }>('delete_media', { paths });
  const gone = new Set(paths);
  const { characterImages, setCharacterImages } = useBoundStore.getState();
  const dropped = characterImages.filter((image) => gone.has(image.path));
  if (dropped.length) {
    const db = await getDb();
    // A few hundred at a time, under SQLite's limit on parameters.
    for (let i = 0; i < dropped.length; i += 500) {
      const chunk = dropped.slice(i, i + 500).map((image) => image.path);
      await db.execute(`DELETE FROM character_images WHERE path IN (${chunk.map(() => '?').join(', ')})`, chunk);
    }
    setCharacterImages(characterImages.filter((image) => !gone.has(image.path)));
  }
  return freed;
}
