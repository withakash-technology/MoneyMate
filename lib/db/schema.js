// Versioned by PRAGMA user_version. Add a new string to the end of
// MIGRATIONS to change the schema; never edit an old one.
const MIGRATIONS = [
  `
  CREATE TABLE profiles (
    id TEXT PRIMARY KEY, user_id TEXT, name TEXT NOT NULL, icon TEXT, color TEXT,
    monthly_budget_minor INTEGER NOT NULL DEFAULT 0, alert_threshold INTEGER NOT NULL DEFAULT 80,
    is_default INTEGER NOT NULL DEFAULT 0, mode TEXT NOT NULL DEFAULT 'salary',
    created_at TEXT, updated_at TEXT, server_seq INTEGER
  );
  CREATE TABLE categories (
    id TEXT PRIMARY KEY, user_id TEXT, profile_id TEXT, name TEXT NOT NULL, icon TEXT, color TEXT,
    type TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT, updated_at TEXT, server_seq INTEGER
  );
  CREATE TABLE recurring_transactions (
    id TEXT PRIMARY KEY, user_id TEXT, profile_id TEXT, category_id TEXT, type TEXT NOT NULL,
    amount_minor INTEGER NOT NULL DEFAULT 0, title TEXT, note TEXT,
    frequency TEXT NOT NULL DEFAULT 'monthly', start_date TEXT, next_due_date TEXT, end_date TEXT,
    is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT, server_seq INTEGER
  );
  CREATE TABLE transactions (
    id TEXT PRIMARY KEY, user_id TEXT, profile_id TEXT, category_id TEXT, recurring_id TEXT,
    type TEXT NOT NULL, amount_minor INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL DEFAULT '', note TEXT,
    created_at TEXT, updated_at TEXT, server_seq INTEGER
  );
  CREATE INDEX idx_tx_profile_time ON transactions (profile_id, created_at DESC);
  CREATE INDEX idx_tx_category ON transactions (category_id);
  CREATE TABLE user_settings (
    user_id TEXT PRIMARY KEY, currency TEXT NOT NULL DEFAULT 'BDT',
    monthly_budget_minor INTEGER NOT NULL DEFAULT 0, alert_threshold INTEGER NOT NULL DEFAULT 80,
    name TEXT, birth_date TEXT, mobile_number TEXT, updated_at TEXT
  );
  -- Changes waiting to reach the cloud. status 'dead' = needs the user.
  CREATE TABLE outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, record_id TEXT NOT NULL,
    op TEXT NOT NULL, payload TEXT, attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0, last_error TEXT,
    status TEXT NOT NULL DEFAULT 'pending', queued_at TEXT NOT NULL
  );
  CREATE INDEX idx_outbox_record ON outbox (table_name, record_id);
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export const migrate = async (db) => {
  const row = await db.get('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    await db.transaction(async () => {
      await db.exec(sql);
      await db.exec(`PRAGMA user_version = ${version + 1}`);
    });
    version += 1;
  }
  return version;
};

export const getMeta = async (db, key, fallback = null) => {
  const r = await db.get('SELECT value FROM meta WHERE key = ?', [key]);
  return r ? JSON.parse(r.value) : fallback;
};
export const setMeta = (db, key, value) =>
  db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
