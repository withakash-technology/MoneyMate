// An in-memory stand-in for the Supabase backend after migration 0003:
// server_seq stamping, tombstones on delete, and the sync_pull RPC.
exports.createFakeServer = () => {
  const tables = Object.fromEntries(['profiles', 'categories', 'wallets', 'people', 'recurring_transactions', 'transactions', 'debt_entries', 'tool_items', 'user_settings'].map((t) => [t, new Map()]));
  const tombstones = [];
  let seq = 0;
  const server = {
    tables, tombstones, purgeHorizon: 0, calls: [],
    // (op, table, payload) -> error object | null. Set per test.
    failWhen: null,
    hardDelete(table, id, userId = 'u1') {
      tables[table].delete(id);
      tombstones.push({ table, row_id: id, user_id: userId, deleted_at: new Date().toISOString(), server_seq: ++seq });
    },
    insertDirect(table, row) {
      tables[table].set(row.id, { ...row, server_seq: ++seq });
    },
  };

  const respond = (op, table, payload, fn) => {
    server.calls.push({ op, table, payload });
    const err = server.failWhen && server.failWhen(op, table, payload);
    if (err) return { error: err };
    return fn();
  };

  const from = (table) => ({
    upsert: (payload) => Promise.resolve(respond('upsert', table, payload, () => {
      const key = table === 'user_settings' ? payload.user_id : payload.id;
      const stored = { ...payload, amount: payload.amount != null ? Number(payload.amount) : undefined, server_seq: ++seq };
      if (stored.amount === undefined) delete stored.amount;
      if (payload.monthly_budget != null) stored.monthly_budget = Number(payload.monthly_budget);
      tables[table].set(key, stored);
      return { error: null };
    })),
    delete: () => {
      const f = {};
      const chain = { eq: (col, val) => { f[col] = val; return chain; }, then: (res, rej) => Promise.resolve(respond('delete', table, { ...f }, () => {
        if (tables[table].has(f.id)) server.hardDelete(table, f.id, f.user_id);
        return { error: null };
      })).then(res, rej) };
      return chain;
    },
    select: () => {
      const f = {};
      const chain = {
        eq: (col, val) => { f[col] = val; return chain; },
        maybeSingle: async () => {
          const rows = [...tables[table].values()].filter((r) => Object.entries(f).every(([k, v]) => r[k] === v));
          return { data: rows[0] || null, error: null };
        },
      };
      return chain;
    },
  });

  const rpc = async (name, args) => {
    if (name !== 'sync_pull') return { data: null, error: { message: 'unknown rpc' } };
    const { p_table: table, p_since: since, p_limit: limit } = args;
    server.calls.push({ op: 'rpc', table, payload: args });
    if (since > 0 && since < server.purgeHorizon) {
      return { data: { rows: [], tombstones: [], next_since: 0, has_more: false, reset_required: true, purge_horizon: server.purgeHorizon }, error: null };
    }
    const items = [
      ...[...tables[table].values()].filter((r) => r.server_seq > since).map((r) => ({ k: 'r', s: r.server_seq, v: r })),
      ...tombstones.filter((t) => t.table === table && t.server_seq > since).map((t) => ({ k: 'd', s: t.server_seq, v: { row_id: t.row_id, deleted_at: t.deleted_at, server_seq: t.server_seq } })),
    ].sort((a, b) => a.s - b.s);
    const page = items.slice(0, limit);
    return {
      data: {
        rows: page.filter((i) => i.k === 'r').map((i) => i.v),
        tombstones: page.filter((i) => i.k === 'd').map((i) => i.v),
        next_since: page.length ? page[page.length - 1].s : since,
        has_more: items.length > limit, reset_required: false, purge_horizon: server.purgeHorizon,
      },
      error: null,
    };
  };

  server.client = { from, rpc };
  return server;
};
