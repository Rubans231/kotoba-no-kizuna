import initSqlJs from 'sql.js';
import type { Database, SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

/**
 * Development only: tauri-plugin-sql for the labs, as SQLite in WebAssembly,
 * in memory, with every migration of src-tauri/migrations run in order, so
 * the whole app can run in a browser without the backend.
 */
const migrations = import.meta.glob('../../src-tauri/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

let db: Promise<Database> | null = null;

function open(): Promise<Database> {
  db ??= initSqlJs({ locateFile: () => wasmUrl }).then((SQL) => {
    const database = new SQL.Database();
    for (const [path, sql] of Object.entries(migrations).sort(([a], [b]) => a.localeCompare(b))) {
      try {
        database.exec(sql);
      } catch (err) {
        console.warn(`Migration ${path} failed in the lab:`, err);
      }
    }
    return database;
  });
  return db;
}

/** Answers plugin:sql|load, |execute, |select and |close as the plugin does. */
export async function sqlCommand(command: string, args: { db?: string; query?: string; values?: unknown[] }): Promise<unknown> {
  const database = await open();
  const values = (args.values ?? []).map((v) => (typeof v === 'boolean' ? Number(v) : v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : v)) as SqlValue[];
  if (command.endsWith('|load')) return args.db;
  if (command.endsWith('|close')) return true;
  if (command.endsWith('|execute')) {
    database.run(args.query ?? '', values);
    const id = database.exec('SELECT last_insert_rowid()')[0]?.values[0]?.[0] ?? 0;
    return [database.getRowsModified(), id];
  }
  if (command.endsWith('|select')) {
    const statement = database.prepare(args.query ?? '');
    statement.bind(values);
    const rows: Record<string, unknown>[] = [];
    while (statement.step()) rows.push(statement.getAsObject());
    statement.free();
    return rows;
  }
  return null;
}
