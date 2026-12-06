const Database = require('better-sqlite3');
const { createAdapter } = require('../../lib/db/adapter');
const { migrate } = require('../../lib/db/schema');

// In-memory SQLite behind the same async interface the app uses.
exports.makeTestDb = async () => {
  const raw = new Database(':memory:');
  const db = createAdapter({
    exec: async (sql) => { raw.exec(sql); },
    run: async (sql, params = []) => {
      const r = raw.prepare(sql).run(...params);
      return { changes: r.changes, lastInsertRowid: Number(r.lastInsertRowid) };
    },
    all: async (sql, params = []) => raw.prepare(sql).all(...params),
    get: async (sql, params = []) => raw.prepare(sql).get(...params) ?? null,
  });
  await migrate(db);
  return db;
};
