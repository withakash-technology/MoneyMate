import * as SQLite from 'expo-sqlite';
import { createAdapter } from './adapter';
import { migrate } from './schema';

let dbPromise = null;

// One shared connection for the whole app. Opening runs migrations.
export const getDb = () => {
  if (!dbPromise) {
    dbPromise = (async () => {
      const raw = await SQLite.openDatabaseAsync('moneymate.db');
      await raw.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
      const db = createAdapter({
        exec: (sql) => raw.execAsync(sql),
        run: async (sql, params = []) => {
          const r = await raw.runAsync(sql, params);
          return { changes: r.changes, lastInsertRowid: r.lastInsertRowId };
        },
        all: (sql, params = []) => raw.getAllAsync(sql, params),
        get: async (sql, params = []) => (await raw.getFirstAsync(sql, params)) ?? null,
      });
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
};

// Sign-out / account switch: drop everything and start from an empty schema.
export const resetDb = async () => {
  const db = await getDb();
  await db.exec(`
    DELETE FROM outbox; DELETE FROM tool_items; DELETE FROM debt_entries; DELETE FROM people; DELETE FROM wallets; DELETE FROM transactions; DELETE FROM recurring_transactions;
    DELETE FROM categories; DELETE FROM profiles; DELETE FROM user_settings; DELETE FROM meta;
  `);
};
