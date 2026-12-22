import { fromServer, toServer } from '../money';

// One entry per synced table: how a local SQLite row maps to the cloud row.
//   cols    local column names (server_seq is local-only bookkeeping)
//   money   local integer-minor column -> cloud numeric column
//   bools   stored 0/1 locally, boolean in the cloud
//   json    stored as a JSON string locally, jsonb in the cloud
//   optional  the server may not have this table yet (migration not run):
//             its changes wait quietly instead of failing
export const TABLES = {
  profiles: {
    pk: 'id',
    cols: ['id', 'user_id', 'name', 'icon', 'color', 'monthly_budget_minor', 'alert_threshold', 'is_default', 'mode', 'created_at', 'updated_at'],
    money: { monthly_budget_minor: 'monthly_budget' },
    bools: ['is_default'],
  },
  categories: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'name', 'icon', 'color', 'type', 'is_default', 'created_at', 'updated_at'],
    money: {},
    bools: ['is_default'],
  },
  recurring_transactions: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'category_id', 'type', 'amount_minor', 'title', 'note', 'frequency', 'start_date', 'next_due_date', 'end_date', 'is_active', 'remind_days_before', 'auto_post', 'created_at', 'updated_at'],
    money: { amount_minor: 'amount' },
    bools: ['is_active', 'auto_post'],
  },
  transactions: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'category_id', 'recurring_id', 'wallet_id', 'to_wallet_id', 'source_ref', 'type', 'amount_minor', 'title', 'note', 'created_at', 'updated_at'],
    money: { amount_minor: 'amount' },
    bools: [],
  },
  wallets: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'name', 'kind', 'icon', 'color', 'opening_balance_minor', 'fee_pct', 'is_default', 'is_archived', 'sort_order', 'currency', 'created_at', 'updated_at'],
    money: { opening_balance_minor: 'opening_balance' },
    bools: ['is_default', 'is_archived'],
  },
  people: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'name', 'phone', 'note', 'created_at', 'updated_at'],
    money: {},
    bools: [],
  },
  debt_entries: {
    pk: 'id',
    cols: ['id', 'user_id', 'profile_id', 'person_id', 'wallet_id', 'kind', 'amount_minor', 'note', 'entry_date', 'due_date', 'created_at', 'updated_at'],
    money: { amount_minor: 'amount' },
    bools: [],
  },
  tool_items: {
    pk: 'id',
    cols: ['id', 'user_id', 'kind', 'title', 'data', 'due_date', 'created_at', 'updated_at'],
    money: {},
    bools: [],
    json: ['data'],
    optional: true,
  },
  // One row per user, keyed by user_id, outside the sync_pull cursor.
  user_settings: {
    pk: 'user_id',
    noSeq: true,
    cols: ['user_id', 'currency', 'monthly_budget_minor', 'alert_threshold', 'name', 'birth_date', 'mobile_number', 'updated_at'],
    money: { monthly_budget_minor: 'monthly_budget' },
    bools: [],
  },
};

// Parents before children so foreign keys resolve when pushing.
export const PUSH_ORDER = ['profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries', 'tool_items'];
// Tables served by the sync_pull RPC (everything except user_settings).
export const SYNC_TABLES = PUSH_ORDER;

export const parseJson = (value) => {
  if (value && typeof value === 'object') return value;
  try {
    return JSON.parse(value || '{}') || {};
  } catch {
    return {};
  }
};

// Local row -> payload for the cloud API.
export const toCloud = (table, row) => {
  const spec = TABLES[table];
  const out = {};
  for (const col of spec.cols) {
    if (!(col in row)) continue;
    if (spec.money[col]) out[spec.money[col]] = toServer(row[col]);
    else if (spec.bools.includes(col)) out[col] = !!row[col];
    else if (spec.json?.includes(col)) out[col] = parseJson(row[col]);
    else out[col] = row[col];
  }
  return out;
};

// Cloud row -> local row (also carries server_seq for the pull cursor).
export const fromCloud = (table, cloud) => {
  const spec = TABLES[table];
  const out = {};
  for (const col of spec.cols) {
    if (spec.money[col]) out[col] = fromServer(cloud[spec.money[col]]);
    else if (spec.bools.includes(col)) out[col] = cloud[col] ? 1 : 0;
    else if (spec.json?.includes(col)) out[col] = JSON.stringify(cloud[col] ?? {});
    else out[col] = cloud[col] ?? null;
  }
  if (!spec.noSeq) out.server_seq = cloud.server_seq ?? null;
  return out;
};

export const upsertRow = async (db, table, row) => {
  const spec = TABLES[table];
  const cols = spec.noSeq ? spec.cols : [...spec.cols, 'server_seq'];
  const values = cols.map((c) => (row[c] === undefined ? null : typeof row[c] === 'boolean' ? (row[c] ? 1 : 0) : row[c]));
  const sql = `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
    ON CONFLICT(${spec.pk}) DO UPDATE SET ${cols.filter((c) => c !== spec.pk).map((c) => `${c}=excluded.${c}`).join(',')}`;
  await db.run(sql, values);
};
